package com.codecollab.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.util.Base64;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.DecelerateInterpolator;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;

import com.codecollab.app.sync.RoomSession;
import com.codecollab.app.sync.TextDoc;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.FormatStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

/** One room: editor, console, chat and history. */
public class RoomActivity extends Screen implements RoomSession.Listener, ChatPanel.Host {
    private static final int PICK_FILE = 1;
    private static final int MAX_CONSOLE = 20_000;
    /** The output panel's usual height in dp, and how many people the top bar shows. */
    private static final int CONSOLE = 170, FACES = 4;

    private RoomSession session;
    private String roomId, name;
    private CodeEditor editor;
    private ChatPanel chat;
    private Look look;
    private FrameLayout root, cover;
    private TextView title, subtitle, run, banner, consoleStatus, console, unreadBadge, peek;
    private ImageButton chatButton, runKey;
    private final List<View> undos = new ArrayList<>(), redos = new ArrayList<>();
    private LinearLayout people;
    private View loading, statusDot, consoleDot, consolePanel, consoleBody, keys, bar, inputRow;
    private String covered;
    private boolean typing, wasRunning;
    private int tallest;
    private boolean consoleShown;
    private ValueAnimator sliding, pulse;
    private String lastPhase = "";
    private final Runnable hidePeek = () -> Ui.show(peek, false);
    private ScrollView consoleScroll;
    private EditText input;
    private List<RoomSession.User> users = new ArrayList<>();
    private RoomSession.Output output;
    private String saveStatus = "", batchInput = "";
    private boolean online, opened, batchRunning, renderQueued, cursorQueued;
    private int unread;
    private boolean chatShown;

    /**
     * The room stays open when the phone switches between light and dark, so that no edit is lost.
     * It keeps the look it started with until it's opened again.
     */
    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Configuration keep = new Configuration();
        keep.fontScale = 0;
        keep.uiMode = base.getResources().getConfiguration().uiMode;
        applyOverrideConfiguration(keep);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        roomId = getIntent().getStringExtra("id");
        name = getIntent().getStringExtra("name");
        if (token() == null || roomId == null) {
            signOut(null);
            return;
        }
        look = new Look(this);
        Languages languages = Languages.get(this);
        session = new RoomSession(SERVER, token(), roomId, languages::template, new RoomSession.Loop() {
            @Override public void post(Runnable work) { main.post(work); }
            @Override public void later(Runnable work, long millis) { main.postDelayed(work, millis); }
        }, this);
        build();
        session.open();
        main.postDelayed(() -> {
            if (!opened && !isDestroyed()) showBanner("Waking up the server. This can take about a minute…");
        }, 5000);
    }

    @Override
    protected void onDestroy() {
        if (pulse != null) pulse.cancel();
        if (session != null) session.close();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (chatShown) {
            closeChat();
            return;
        }
        confirm("Leave this room?", session.hasUnsaved()
                ? "Some of your edits haven’t been saved yet. If you leave now, you may lose them." : "Your work is saved.", "Leave", this::finish);
    }

    // ── Layout ───────────────────────────────────────────────────────────────

    private int dp(float value) { return Ui.dp(this, value); }

    private void build() {
        root = new FrameLayout(this);
        LinearLayout page = Ui.column(this);
        root.addView(page);
        page.addView(buildTop());

        banner = look.text("", 14, Look.MEDIUM, R.color.app_error);
        banner.setBackground(look.shape(look.color(R.color.app_error_bg), 0, 14));
        banner.setPadding(dp(14), dp(10), dp(14), dp(10));
        banner.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        banner.setVisibility(View.GONE);
        LinearLayout.LayoutParams inset = Ui.wide(this, 0);
        inset.setMargins(dp(12), 0, dp(12), dp(8));
        page.addView(banner, inset);

        editor = new CodeEditor(this);
        editor.setReadOnly(true);
        editor.setListener(new CodeEditor.Listener() {
            @Override
            public void onEdit(int at, int removed, String inserted) {
                session.edit(at, removed, inserted);
                refreshTools();
            }

            @Override
            public void onCursor() { shareCursor(); }
        });
        editor.setOnFocusChangeListener((v, on) -> refreshBars());
        page.addView(look.rule(), new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
        FrameLayout middle = new FrameLayout(this);
        middle.addView(editor);
        middle.addView(loading = buildLoading(), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        page.addView(middle, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        page.addView(consolePanel = buildConsole());
        page.addView(keys = buildKeys());
        page.addView(bar = buildBar());

        peek = look.text("", 14, Look.MEDIUM, R.color.app_ink);
        peek.setMaxLines(2);
        peek.setEllipsize(TextUtils.TruncateAt.END);
        peek.setMaxWidth(dp(280));
        peek.setPadding(dp(14), dp(10), dp(14), dp(10));
        peek.setBackground(look.outlined(16));
        peek.setElevation(dp(6));
        peek.setVisibility(View.GONE);
        Ui.asButton(peek);
        peek.setOnClickListener(v -> openChat());
        FrameLayout.LayoutParams corner = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.END | Gravity.TOP);
        corner.setMargins(dp(12), dp(64), dp(12), 0);
        root.addView(peek, corner);

        chat = new ChatPanel(this, this);
        chat.setVisibility(View.GONE);
        root.addView(chat);
        // The keyboard makes the page shorter. The app never turns sideways, so nothing else does by this much.
        root.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            tallest = Math.max(tallest, b - t);
            boolean now = b - t < tallest - dp(140);
            if (now == typing) return;
            typing = now;
            main.post(this::refreshBars);
        });
        setContentView(root);
        refresh();
        refreshBars();
    }

    private View buildTop() {
        LinearLayout top = Ui.row(this), names = Ui.column(this), state = Ui.row(this);
        top.setPadding(dp(4), dp(4), dp(4), dp(4));
        top.addView(look.icon(R.drawable.ic_back, "Leave room", this::onBackPressed));
        cover = new FrameLayout(this);
        cover.setPadding(dp(5), 0, dp(5), 0);
        cover.setMinimumHeight(dp(48));
        Ui.asButton(cover);
        Feel.whilePressed(cover, 1.1f, -8, 0);
        cover.setOnClickListener(v -> showLanguages());
        top.addView(cover);

        title = look.text(name, 17, Look.SEMIBOLD, R.color.app_ink);
        title.setSingleLine();
        title.setEllipsize(TextUtils.TruncateAt.END);
        statusDot = new View(this);
        state.addView(statusDot, new LinearLayout.LayoutParams(dp(8), dp(8)));
        subtitle = look.text("", 13, Look.REGULAR, R.color.app_muted);
        subtitle.setSingleLine();
        subtitle.setPadding(dp(6), 0, dp(8), 0);
        state.addView(subtitle);
        people = Ui.row(this);
        state.addView(people);
        names.addView(title);
        names.addView(state);
        names.setMinimumHeight(dp(48));
        names.setPadding(dp(6), 0, dp(4), 0);
        names.setGravity(Gravity.CENTER_VERTICAL);
        names.setBackground(look.tappable(R.color.app_ink, null, look.shape(0xFFFFFFFF, 0, 12)));
        Ui.asButton(names);
        Feel.press(names);
        names.setOnClickListener(v -> showUsers());
        top.addView(names, Ui.fill());

        FrameLayout box = new FrameLayout(this);
        chatButton = look.icon(R.drawable.ic_chat, "Chat", this::openChat);
        box.addView(chatButton);
        unreadBadge = look.text("", 11, Look.SEMIBOLD, R.color.app_on_primary);
        unreadBadge.setGravity(Gravity.CENTER);
        unreadBadge.setMinWidth(dp(18));
        unreadBadge.setPadding(dp(4), 0, dp(4), 0);
        unreadBadge.setBackground(look.shape(look.color(R.color.app_primary), 0, 9));
        unreadBadge.setVisibility(View.GONE);
        unreadBadge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams corner = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.END | Gravity.TOP);
        corner.setMargins(0, dp(4), dp(2), 0);
        box.addView(unreadBadge, corner);
        top.addView(box);
        View[] more = new View[1];
        more[0] = look.icon(R.drawable.ic_more, "More options", () -> showMenu(more[0]));
        top.addView(more[0]);
        return top;
    }

    private View buildLoading() {
        LinearLayout box = Ui.column(this);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(look.color(R.color.app_bg));
        box.setClickable(true);
        BooksView books = new BooksView(this);
        box.addView(books);
        TextView words = look.text("Opening your room…", 16, Look.MEDIUM, R.color.app_muted);
        words.setGravity(Gravity.CENTER);
        box.addView(words, Ui.wide(this, 8));
        books.fanOut();
        return box;
    }

    /** What sits at the bottom while nobody types. */
    private View buildBar() {
        LinearLayout row = Ui.row(this);
        row.setPadding(dp(8), dp(6), dp(12), dp(8));
        addHistory(row);
        TextView show = look.link("Output", () -> showConsole(consolePanel.getVisibility() != View.VISIBLE));
        show.setPadding(dp(12), 0, dp(12), 0);
        look.lead(show, R.drawable.ic_output, 20);
        row.addView(show);
        row.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        run = look.button("Run", true, this::runOrStop);
        run.setPadding(dp(20), 0, dp(24), 0);
        row.addView(run);
        return row;
    }

    private void addHistory(LinearLayout row) {
        View undo = look.icon(R.drawable.ic_undo, "Undo", () -> editor.undo()), redo = look.icon(R.drawable.ic_redo, "Redo", () -> editor.redo());
        undos.add(undo);
        redos.add(redo);
        row.addView(undo);
        row.addView(redo);
    }

    // ── Output panel ─────────────────────────────────────────────────────────

    private View buildConsole() {
        LinearLayout panel = Ui.column(this), top = Ui.row(this), row = Ui.row(this);
        GradientDrawable sheet = look.card();
        float round = dp(20);
        sheet.setCornerRadii(new float[]{round, round, round, round, 0, 0, 0, 0});
        panel.setBackground(sheet);
        panel.setVisibility(View.GONE);

        // The whole header drags the panel taller, shorter, or away.
        LinearLayout header = Ui.column(this);
        View grip = new View(this);
        grip.setBackground(look.shape(look.color(R.color.app_line), 0, 2));
        LinearLayout.LayoutParams center = new LinearLayout.LayoutParams(dp(36), dp(4));
        center.gravity = Gravity.CENTER_HORIZONTAL;
        center.topMargin = dp(8);
        header.addView(grip, center);
        top.setPadding(dp(16), 0, dp(4), 0);
        consoleDot = new View(this);
        top.addView(consoleDot, new LinearLayout.LayoutParams(dp(10), dp(10)));
        consoleStatus = look.text("Output", 15, Look.SEMIBOLD, R.color.app_ink);
        consoleStatus.setPadding(dp(8), 0, 0, 0);
        consoleStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        top.addView(consoleStatus, Ui.fill());
        top.addView(look.icon(R.drawable.ic_copy, "Copy output", () -> copy("Output", console.getText().toString())));
        top.addView(look.icon(R.drawable.ic_close, "Hide output", () -> showConsole(false)));
        header.addView(top);
        header.setOnTouchListener(new View.OnTouchListener() {
            private float from;
            private int height;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        from = e.getRawY();
                        height = consoleBody.getHeight();
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        setConsoleHeight(Math.max(0, Math.min(mostConsole(), Math.round(height + from - e.getRawY()))));
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        int now = consoleBody.getLayoutParams().height;
                        // It snaps to closed, the usual height, or tall.
                        if (now < dp(CONSOLE) * 0.6f) showConsole(false);
                        else {
                            Feel.tick(v);
                            slideConsole(now, now < (dp(CONSOLE) + mostConsole()) / 2 ? dp(CONSOLE) : mostConsole(), null);
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
        panel.addView(header);

        consoleScroll = new ScrollView(this);
        console = look.text("Run your code to see what it prints.", 14, Look.REGULAR, R.color.app_ink);
        console.setTypeface(Typeface.MONOSPACE);
        console.setTextIsSelectable(true);
        console.setPadding(dp(16), 0, dp(16), dp(12));
        consoleScroll.addView(console);
        consoleBody = consoleScroll;
        panel.addView(consoleScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(CONSOLE)));

        row.setPadding(dp(12), 0, dp(4), dp(8));
        input = new EditText(this);
        input.setHint("Type input, then send");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        look.box(input);
        input.setTypeface(Typeface.MONOSPACE);
        input.setImeOptions(EditorInfo.IME_ACTION_SEND);
        input.setOnEditorActionListener((v, id, event) -> {
            if (event == null || event.getAction() == KeyEvent.ACTION_DOWN) sendInput();
            return true;
        });
        row.addView(input, Ui.fill());
        TextView end = look.link("End input", () -> session.endInput());
        end.setPadding(dp(10), 0, dp(10), 0);
        row.addView(end);
        row.addView(look.icon(R.drawable.ic_send, "Send input", this::sendInput));
        row.setVisibility(View.GONE);
        panel.addView(inputRow = row);
        return panel;
    }

    private int mostConsole() { return Math.max(dp(CONSOLE), Math.round(root.getHeight() * 0.55f)); }

    private void setConsoleHeight(int height) {
        consoleBody.getLayoutParams().height = height;
        consoleBody.requestLayout();
    }

    private void slideConsole(int from, int to, Runnable after) {
        if (sliding != null) sliding.cancel();
        sliding = ValueAnimator.ofInt(from, to).setDuration(260);
        sliding.setInterpolator(new DecelerateInterpolator(1.6f));
        sliding.addUpdateListener(a -> setConsoleHeight((int) a.getAnimatedValue()));
        if (after != null) sliding.addListener(new AnimatorListenerAdapter() {
            private boolean cancelled;
            @Override public void onAnimationCancel(Animator a) { cancelled = true; }
            @Override public void onAnimationEnd(Animator a) { if (!cancelled) after.run(); }
        });
        sliding.start();
    }

    private void showConsole(boolean on) {
        if (on == consoleShown) return;
        consoleShown = on;
        if (on) {
            consolePanel.setVisibility(View.VISIBLE);
            slideConsole(0, dp(CONSOLE), null);
        } else {
            if (input.hasFocus()) hideKeyboard();
            slideConsole(consoleBody.getLayoutParams().height, 0, () -> consolePanel.setVisibility(View.GONE));
        }
    }

    // ── Keys above the keyboard ──────────────────────────────────────────────

    private View buildKeys() {
        LinearLayout line = Ui.row(this), row = Ui.row(this);
        line.setPadding(0, dp(4), dp(8), dp(4));
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        row.setPadding(dp(4), 0, dp(4), 0);
        addHistory(row);
        addKey(row, "Tab", "Tab", () -> editor.type("    "));
        addKey(row, "←", "Left", () -> editor.move(-1));
        addKey(row, "→", "Right", () -> editor.move(1));
        addKey(row, "↑", "Up", () -> editor.moveLine(-1));
        addKey(row, "↓", "Down", () -> editor.moveLine(1));
        for (String key : "{ } ( ) [ ] < > ; : \" ' = + - * / _ & | ! # % $ \\ `".split(" ")) addKey(row, key, null, () -> editor.type(key));
        scroll.addView(row);
        line.addView(scroll, Ui.fill());
        runKey = look.icon(R.drawable.ic_run, "Run", this::runOrStop);
        runKey.setImageTintList(ColorStateList.valueOf(look.color(R.color.app_on_primary)));
        runKey.setBackground(look.tappable(R.color.app_on_primary, look.shape(look.color(R.color.app_primary), 0, 24), null));
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(dp(48), dp(48));
        gap.leftMargin = dp(6);
        line.addView(runKey, gap);
        line.setVisibility(View.GONE);
        return line;
    }

    /** A key. The arrows repeat while they are held. */
    private void addKey(LinearLayout row, String label, String spoken, Runnable action) {
        TextView key = look.text(label, 16, Look.MEDIUM, R.color.app_ink);
        if (label.length() == 1) key.setTypeface(Typeface.MONOSPACE);
        key.setGravity(Gravity.CENTER);
        key.setMinWidth(dp(42));
        key.setMinHeight(dp(44));
        if (label.length() > 1) key.setPadding(dp(10), 0, dp(10), 0);
        key.setContentDescription(spoken);
        key.setBackground(look.tappable(R.color.app_ink, look.card(), null));
        Ui.asButton(key);
        Feel.whilePressed(key, 0.86f, 0, 0);
        Runnable press = () -> {
            editor.requestFocus();
            action.run();
            Feel.tick(key);
        };
        key.setOnClickListener(v -> press.run());
        if ("←→↑↓".contains(label)) key.setOnLongClickListener(v -> {
            main.post(new Runnable() {
                @Override
                public void run() {
                    if (!key.isPressed() || isDestroyed()) return;
                    press.run();
                    main.postDelayed(this, 60);
                }
            });
            return true;
        });
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        gap.setMargins(dp(3), 0, dp(3), 0);
        row.addView(key, gap);
    }

    /** Keys while typing code, the bar otherwise. */
    private void refreshBars() {
        boolean canEdit = opened && session.isEditor(), coding = typing && editor.hasFocus();
        Ui.show(keys, coding && canEdit);
        Ui.show(bar, !typing);
        // Code gets the little space there is above the keyboard.
        if (coding && consoleShown && !session.isRunning() && !batchRunning) {
            if (sliding != null) sliding.cancel();
            consoleShown = false;
            consolePanel.setVisibility(View.GONE);
        }
    }

    // ── What's shown ─────────────────────────────────────────────────────────

    private void refresh() {
        boolean canEdit = opened && session.isEditor(), running = session.isRunning(), busy = running || batchRunning;
        title.setText(name == null || name.isEmpty() ? "Room" : name);
        String state = !online ? (opened ? "Reconnecting…" : "Connecting…") : !canEdit ? "View only" : saveStatus.isEmpty() ? "Live" : saveStatus;
        subtitle.setText(state);
        boolean trouble = !online || saveStatus.equals("Unsaved");
        statusDot.setBackground(look.shape(look.color(trouble ? R.color.app_error : saveStatus.equals("Saving…") ? R.color.app_accent : R.color.app_ok), 0, 4));

        showCover(session.language());
        cover.setEnabled(canEdit);
        cover.setContentDescription("Language: " + Languages.get(this).name(session.language()));
        Ui.show(run, canEdit);
        run.setText(running ? "Stop" : batchRunning ? "Running…" : "Run");
        int ink = busy ? R.color.app_error : R.color.app_on_primary;
        run.setTextColor(look.color(ink));
        run.setBackground(look.tappable(ink, look.shape(look.color(busy ? R.color.app_error_bg : R.color.app_primary), 0, 26), null));
        look.lead(run, busy ? R.drawable.ic_stop : R.drawable.ic_run, 20);
        runKey.setImageResource(busy ? R.drawable.ic_stop : R.drawable.ic_run);
        runKey.setContentDescription(busy ? "Stop" : "Run");
        if (busy != wasRunning) {
            wasRunning = busy;
            Feel.pop(run, 0.9f);
            Feel.pop(runKey, 0.8f);
        }
        for (View v : undos) Ui.show(v, canEdit);
        for (View v : redos) Ui.show(v, canEdit);
        refreshTools();
    }

    /** The book of the room's language, which turns over when it changes. */
    private void showCover(String key) {
        if (key.equals(covered)) return;
        boolean first = covered == null;
        covered = key;
        Runnable swap = () -> {
            cover.removeAllViews();
            cover.addView(new BookView(this, covered, 27, 0), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        };
        if (first) swap.run();
        else Feel.flip(cover, swap);
    }

    private void showPeople() {
        int before = people.getChildCount(), most = getResources().getConfiguration().fontScale > 1.2f ? 2 : FACES, shown = Math.min(most, users.size());
        people.removeAllViews();
        for (int i = 0; i < shown; i++) {
            RoomSession.User user = users.get(i);
            boolean rest = i == most - 1 && users.size() > most;
            TextView face = look.initial(user.name, editor.colorOf(user.id), 20);
            if (rest) {
                face.setText("+" + (users.size() - most + 1));
                face.setTextColor(look.color(R.color.app_ink));
                face.setBackground(look.shape(look.color(R.color.app_field), look.color(R.color.app_line), 10));
            }
            LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            if (i > 0) gap.leftMargin = -dp(5);
            people.addView(face, gap);
            if (i >= before) Feel.pop(face, 0);
        }
        ((View) title.getParent()).setContentDescription(title.getText() + ". " + users.size() + (users.size() == 1 ? " person" : " people") + " here");
    }

    private void refreshTools() {
        for (View v : undos) v.setEnabled(editor.canUndo());
        for (View v : redos) v.setEnabled(editor.canRedo());
    }

    private void showBanner(String text) {
        banner.setText(text);
        Ui.show(banner, text != null);
    }

    private void hideKeyboard() {
        getSystemService(InputMethodManager.class).hideSoftInputFromWindow(editor.getWindowToken(), 0);
    }

    // ── Menu ─────────────────────────────────────────────────────────────────

    private void showMenu(View anchor) {
        PopupMenu menu = new PopupMenu(this, anchor);
        addItem(menu, "Invite people", () -> showInvitations(roomId, name));
        addItem(menu, "People here", this::showUsers);
        addItem(menu, "Copy all code", () -> copy("Code", session.text()));
        if (session.isEditor()) addItem(menu, "Save a snapshot", () -> ask("Save a snapshot", "", "Label (optional)", InputType.TYPE_CLASS_TEXT, "Save", this::saveSnapshot));
        addItem(menu, "Version history", this::showHistory);
        addItem(menu, "Show output", () -> showConsole(true));
        menu.show();
    }

    private void addItem(PopupMenu menu, String label, Runnable action) {
        menu.getMenu().add(label).setOnMenuItemClickListener(x -> {
            action.run();
            return true;
        });
    }

    /** Everyone in the room. Tapping someone goes to the line they're working on. */
    private void showUsers() {
        LinearLayout list = Ui.column(this);
        list.setPadding(dp(12), dp(8), dp(12), 0);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        AlertDialog box = dialog().setTitle("People here").setView(scroll).setPositiveButton("Done", null).setNeutralButton("Invite", (d, w) -> showInvitations(roomId, name)).create();
        for (RoomSession.User user : users) {
            LinearLayout row = Ui.row(this), words = Ui.column(this);
            row.setPadding(dp(12), dp(8), dp(12), dp(8));
            row.addView(look.initial(user.name, editor.colorOf(user.id), 36));
            words.setPadding(dp(12), 0, 0, 0);
            words.addView(look.text(user.name, 16, Look.SEMIBOLD, R.color.app_ink));
            words.addView(look.text(user.role.equals("editor") ? "Can edit" : "View only", 14, Look.REGULAR, R.color.app_muted));
            row.addView(words, Ui.fill());
            row.setBackground(look.tappable(R.color.app_ink, null, look.shape(0xFFFFFFFF, 0, 12)));
            Ui.asButton(row);
            Feel.press(row);
            row.setOnClickListener(v -> {
                if (editor.goToPeer(user.id)) box.dismiss();
                else Feel.refuse(row);
            });
            list.addView(row);
        }
        box.show();
    }

    /** The same row of books as on the dashboard. */
    private void showLanguages() {
        if (!session.isEditor()) return;
        hideKeyboard();
        Carousel books = new Carousel(look, Languages.get(this).listed(), session.language(), (key, settled) -> {});
        dialog().setTitle("Language").setView(books)
                .setPositiveButton("Use this one", (d, w) -> changeLanguage(books.language()))
                .setNeutralButton("All languages", (d, w) -> pickLanguage(session.language(), this::changeLanguage))
                .setNegativeButton("Cancel", null).show();
        books.rollIn();
    }

    private void changeLanguage(String next) {
        if (next.equals(session.language())) return;
        String code = session.text(), label = Languages.get(this).name(next);
        Runnable change = () -> {
            // Announce first: the server snapshots the current code before a switch.
            session.changeLanguage(next);
            editor.setLanguage(next);
            editor.replaceAll(Languages.get(this).template(next));
            refresh();
        };
        if (code.trim().isEmpty() || Languages.get(this).isTemplate(code)) change.run();
        else confirm("Switch to " + label + "?", "This replaces the current code with a starter template for everyone. You can undo it.", "Switch", change);
    }

    // ── History ──────────────────────────────────────────────────────────────

    private void saveSnapshot(String label) {
        String text = label.trim();
        if (text.length() > 100) {
            toast("Use 100 characters or fewer for the label.");
            return;
        }
        String code = session.text();
        request(api -> api.post("/rooms/snapshot", Api.json("roomId", roomId, "code", code, "label", text)), r -> toast("Snapshot saved"));
    }

    private static String string(JSONObject json, String key, String fallback) {
        return json.isNull(key) || json.optString(key).isEmpty() ? fallback : json.optString(key);
    }

    private void showHistory() {
        request(api -> api.get("/rooms/" + roomId + "/snapshots?view=summary"), reply -> {
            JSONArray list = reply.getJSONArray("snapshots");
            if (list.length() == 0) {
                toast("No snapshots yet. Rooms also save one every 10 minutes.");
                return;
            }
            String[] rows = new String[list.length()];
            DateTimeFormatter format = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withZone(ZoneId.systemDefault());
            for (int i = 0; i < rows.length; i++) {
                JSONObject item = list.getJSONObject(i);
                String when;
                try {
                    when = format.format(Instant.parse(item.optString("saved_at")));
                } catch (DateTimeParseException e) {
                    when = "";
                }
                String by = string(item, "saved_by", "");
                rows[i] = string(item, "label", "Unnamed snapshot") + "\n" + when + (by.isEmpty() ? "" : " · " + by);
            }
            dialog().setTitle("Version history")
                    .setItems(rows, (d, i) -> showSnapshot(list.optJSONObject(i)))
                    .setNegativeButton("Close", null).show();
        });
    }

    private void showSnapshot(JSONObject item) {
        request(api -> api.get("/rooms/" + roomId + "/snapshots/" + item.optString("id")), reply -> {
            String code = reply.getString("code");
            TextView view = look.text(code, 13, Look.REGULAR, R.color.app_ink);
            view.setTypeface(Typeface.MONOSPACE);
            view.setTextIsSelectable(true);
            view.setPadding(dp(20), dp(12), dp(20), dp(12));
            HorizontalScrollView sideways = new HorizontalScrollView(this);
            sideways.addView(view);
            ScrollView scroll = new ScrollView(this);
            scroll.addView(sideways);
            AlertDialog.Builder dialog = dialog().setTitle(string(item, "label", "Unnamed snapshot")).setView(scroll)
                    .setNegativeButton("Close", null).setNeutralButton("Copy", (d, w) -> copy("Code", code));
            if (session.isEditor()) dialog.setPositiveButton("Restore", (d, w) -> confirm("Restore this version?",
                    "It replaces the current code for everyone. You can undo it.", "Restore", () -> editor.replaceAll(code)));
            dialog.show();
        });
    }

    // ── Running code ─────────────────────────────────────────────────────────

    private void runOrStop() {
        if (session.isRunning()) {
            session.stopRun();
            return;
        }
        if (batchRunning) return;
        if (session.text().trim().isEmpty()) {
            toast("Write some code first.");
            return;
        }
        if (session.text().length() > 100_000) {
            toast("This file is too long to run. The limit is 100,000 characters.");
            return;
        }
        String key = session.language();
        if (Languages.get(this).interactive(key)) {
            hideKeyboard();
            showConsole(true);
            session.startRun();
            refresh();
        } else {
            ask("Program input", batchInput, "Input (optional)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS,
                    "Run", value -> runBatch(key, value));
        }
    }

    private void runBatch(String key, String stdin) {
        batchInput = stdin;
        batchRunning = true;
        hideKeyboard();
        showConsole(true);
        showStatus("Running…", R.color.app_accent, true);
        console.setText("");
        refresh();
        String code = session.text();
        request(api -> api.post("/execute/run", Api.json("code", code, "language", key, "stdin", stdin, "roomId", roomId, "runner", Languages.get(this).runner(key))), reply -> {
            batchRunning = false;
            onOutput(RoomSession.result(reply));
            session.shareResult(reply);
            refresh();
        }, e -> {
            batchRunning = false;
            onOutput(RoomSession.result(Api.json("error", e.getMessage(), "exitCode", 1)));
            refresh();
        });
    }

    private void sendInput() {
        session.sendInput(input.getText().toString());
        input.setText("");
    }

    @Override
    public void onOutput(RoomSession.Output value) {
        output = value;
        showConsole(true);
        // Programs can print very fast; redraw at most 20 times a second.
        if (renderQueued) return;
        renderQueued = true;
        main.postDelayed(this::renderOutput, 50);
    }

    private void renderOutput() {
        renderQueued = false;
        if (isDestroyed() || output == null) return;
        RoomSession.Output o = output;
        SpannableStringBuilder text = new SpannableStringBuilder();
        if (!o.compilerMessage.isEmpty()) append(text, o.compilerMessage + "\n", R.color.app_accent);
        if (o.transcript != null) {
            append(text, o.transcript, R.color.app_ink);
        } else {
            append(text, o.output, R.color.app_ink);
            append(text, o.error, R.color.app_error);
        }
        if (o.phase.equals("connecting")) append(text, "Connecting to the runner. Startup can take about a minute.", R.color.app_muted);
        else if (o.phase.equals("retrying")) append(text, "Trying to reconnect. Your code hasn’t started yet.", R.color.app_muted);
        else if (o.phase.isEmpty() && text.length() == 0) append(text, "(no output)", R.color.app_muted);
        console.setText(text);

        String status;
        int color = R.color.app_muted;
        boolean ended = o.phase.isEmpty() && !lastPhase.isEmpty();
        lastPhase = o.phase;
        if (o.phase.equals("running")) status = "Running";
        else if (o.phase.equals("compiling")) status = "Compiling…";
        else if (!o.phase.isEmpty()) status = "Starting…";
        else if (o.stopped) status = "Stopped";
        else if (o.exitCode != null && o.exitCode == 0) {
            status = "Finished";
            color = R.color.app_ok;
            if (ended) Feel.tick(consolePanel);
        } else {
            status = o.signal.isEmpty() ? o.exitCode == null ? "Ended" : "Exit code " + o.exitCode : "Ended by " + o.signal;
            color = R.color.app_error;
            if (ended) Feel.refuse(consoleStatus);
        }
        showStatus(status, color, !o.phase.isEmpty());
        boolean wantsInput = o.phase.equals("running");
        if (wantsInput != (inputRow.getVisibility() == View.VISIBLE)) {
            Ui.show(inputRow, wantsInput);
            if (!wantsInput && input.hasFocus()) hideKeyboard();
        }
        consoleScroll.post(() -> consoleScroll.scrollTo(0, console.getHeight()));
        refresh();
    }

    private void showStatus(String text, int color, boolean busy) {
        consoleStatus.setText(text);
        consoleDot.setBackground(look.shape(look.color(busy ? R.color.app_accent : color), 0, 5));
        if (!busy) {
            if (pulse != null) pulse.cancel();
            pulse = null;
            consoleDot.setAlpha(1);
        } else if (pulse == null && ValueAnimator.areAnimatorsEnabled()) {
            pulse = ObjectAnimator.ofFloat(consoleDot, View.ALPHA, 1, 0.25f).setDuration(600);
            pulse.setRepeatCount(ValueAnimator.INFINITE);
            pulse.setRepeatMode(ValueAnimator.REVERSE);
            pulse.start();
        }
    }

    private void append(SpannableStringBuilder out, String text, int color) {
        if (text.length() > MAX_CONSOLE) text = "… earlier output hidden …\n" + text.substring(text.length() - MAX_CONSOLE);
        int start = out.length();
        out.append(text);
        out.setSpan(new ForegroundColorSpan(look.color(color)), start, out.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }

    // ── Room events ──────────────────────────────────────────────────────────

    @Override
    public void onRoom(String roomName, String key, boolean canEdit) {
        if (!roomName.isEmpty()) name = roomName;
        editor.setReadOnly(!canEdit);
        onLanguage(key);
    }

    @Override
    public void onLanguage(String key) {
        editor.setLanguage(key);
        refresh();
    }

    @Override
    public void onUsers(List<RoomSession.User> list) {
        users = list;
        chat.setOnline(list.size());
        showPeople();
        refresh();
    }

    @Override
    public void onReady() {
        opened = true;
        editor.clearPeers();
        showBanner(null);
        if (loading.getVisibility() == View.VISIBLE) {
            ObjectAnimator away = ObjectAnimator.ofFloat(loading, View.ALPHA, 1, 0).setDuration(220);
            away.addListener(new AnimatorListenerAdapter() {
                @Override public void onAnimationEnd(Animator a) { Ui.show(loading, false); }
            });
            away.start();
        }
        refresh();
        refreshBars();
    }

    @Override
    public void onText(List<TextDoc.Change> changes) {
        editor.applyRemote(changes);
        refreshTools();
    }

    @Override
    public void onConnection(boolean connected) {
        online = connected;
        if (!connected && opened) {
            editor.clearPeers();
            showBanner("You’re offline. Your edits will sync when you reconnect.");
        }
        refresh();
    }

    @Override
    public void onSaveStatus(String status) {
        saveStatus = status;
        refresh();
    }

    @Override
    public void onError(String message, boolean signInAgain) {
        editor.setReadOnly(true);
        refresh();
        showBanner(message);
        AlertDialog.Builder dialog = dialog().setMessage(message).setCancelable(false);
        if (signInAgain) {
            dialog.setPositiveButton("Sign in", (d, w) -> signOut(null));
            if (session.hasUnsaved()) dialog.setNeutralButton("Copy my code", (d, w) -> copy("Code", session.text()));
        } else {
            dialog.setPositiveButton("Leave room", (d, w) -> finish());
        }
        dialog.show();
    }

    @Override
    public void onNotice(String text) { chat.addNotice(text); }

    @Override
    public void onTyping(Set<String> names) { chat.setTyping(names); }

    @Override
    public void onChat(JSONObject message, boolean mine) {
        chat.addMessage(message, mine);
        if (mine || chatShown) return;
        setUnread(unread + 1);
        String text = message.optString("message");
        peek.setText(message.optString("username") + ": " + (text.isEmpty() ? message.has("attachment") ? "sent a file" : "linked a line of code" : text));
        Ui.show(peek, true);
        Feel.pop(peek, 0.7f);
        main.removeCallbacks(hidePeek);
        main.postDelayed(hidePeek, 4000);
    }

    @Override
    public void onCursor(String id, String user, JSONObject position, JSONObject selection) {
        int at = editor.indexOf(position.optInt("lineNumber", 1), position.optInt("column", 1)), from = at, to = at;
        if (selection != null) {
            from = editor.indexOf(selection.optInt("startLineNumber", 1), selection.optInt("startColumn", 1));
            to = editor.indexOf(selection.optInt("endLineNumber", 1), selection.optInt("endColumn", 1));
        }
        editor.setPeer(id, user, at, from, to);
    }

    @Override
    public void onCursorGone(String id) { editor.removePeer(id); }

    private void shareCursor() {
        if (cursorQueued) return;
        cursorQueued = true;
        main.postDelayed(() -> {
            cursorQueued = false;
            if (isDestroyed()) return;
            int start = Math.max(0, editor.getSelectionStart()), end = Math.max(0, editor.getSelectionEnd());
            int[] a = editor.lineAndColumn(Math.min(start, end)), b = editor.lineAndColumn(Math.max(start, end)), at = end >= start ? b : a;
            session.moveCursor(Api.json("lineNumber", at[0], "column", at[1]),
                    Api.json("startLineNumber", a[0], "startColumn", a[1], "endLineNumber", b[0], "endColumn", b[1]));
        }, 80);
    }

    // ── Chat ─────────────────────────────────────────────────────────────────

    private void setUnread(int count) {
        unread = count;
        unreadBadge.setText(count > 9 ? "9+" : String.valueOf(count));
        Ui.show(unreadBadge, count > 0);
        if (count > 0) Feel.pop(unreadBadge, 0.4f);
        chatButton.setContentDescription(count > 0 ? "Chat, " + count + " unread" : "Chat");
    }

    private void openChat() {
        if (chatShown) return;
        chatShown = true;
        hideKeyboard();
        Ui.show(peek, false);
        setUnread(0);
        chat.setVisibility(View.VISIBLE);
        slideChat(root.getHeight(), 0);
    }

    @Override
    public void closeChat() {
        if (!chatShown) return;
        chatShown = false;
        hideKeyboard();
        slideChat(chat.getTranslationY(), root.getHeight());
        editor.requestFocus();
    }

    private void slideChat(float from, float to) {
        ObjectAnimator slide = ObjectAnimator.ofFloat(chat, View.TRANSLATION_Y, from, to).setDuration(280);
        slide.setInterpolator(new DecelerateInterpolator(1.8f));
        slide.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator a) { if (!chatShown) chat.setVisibility(View.GONE); }
        });
        slide.start();
    }

    @Override
    public int colorOf(String person) { return editor.colorOf(person); }

    @Override
    public RoomSession session() { return session; }

    @Override
    public void pickFile() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE);
        } catch (ActivityNotFoundException e) {
            toast("No file picker is available.");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILE && result == RESULT_OK && data != null && data.getData() != null) chat.attach(data.getData());
    }

    @Override
    public JSONObject currentLine() {
        int line = editor.lineAndColumn(Math.max(0, editor.getSelectionStart()))[0];
        return Api.json("line", line, "language", session.language(),
                "position", Base64.encodeToString(session.encodePosition(editor.indexOf(line, 1)), Base64.NO_WRAP));
    }

    @Override
    public void openLine(JSONObject link) {
        if (!link.optString("language").equals(session.language())) {
            toast("This link points to a different language.");
            return;
        }
        int index;
        try {
            index = session.decodePosition(Base64.decode(link.optString("position"), Base64.DEFAULT));
        } catch (IllegalArgumentException e) {
            index = -1;
        }
        if (index < 0) {
            toast("That line is no longer available.");
            return;
        }
        closeChat();
        editor.goTo(index);
    }
}
