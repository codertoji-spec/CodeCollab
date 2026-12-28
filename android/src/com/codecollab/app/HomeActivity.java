package com.codecollab.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Path;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.text.style.ImageSpan;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONObject;

/** Continue in a recent room, start a new one, or join one with a code, all on one screen. */
public class HomeActivity extends RoomList {
    private static final int CODE = 6, RECENT = 3;

    private TextView avatar;
    private Field name, code;
    private Carousel languages;
    private FrameLayout cover;
    private SwipeRow opened, first;
    private boolean ready;
    private String picked, covered;
    private Button create, join;
    private boolean busy;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = narrow();
        page.setPadding(look.dp(16), 0, look.dp(16), look.dp(16));
        // Keeps the keyboard and cursor away until a box is tapped.
        page.setFocusableInTouchMode(true);
        page.setClipToPadding(false);
        // A book lifted off the shelf may rise over the title.
        page.setClipChildren(false);
        ViewGroup middle = (ViewGroup) centered(page);
        middle.setClipChildren(false);
        scroll.setClipChildren(false);
        scroll.addView(middle);

        // The name and account stay put while the rest scrolls.
        LinearLayout top = narrow(), bar = Ui.row(this);
        top.setPadding(look.dp(20), look.dp(8), look.dp(16), look.dp(4));
        bar.addView(look.heading("CodeCollab", 28), Ui.fill());
        avatar = look.text("", 17, Look.SEMIBOLD, R.color.app_ink);
        avatar.setGravity(Gravity.CENTER);
        avatar.setBackground(look.outlined(24));
        avatar.setContentDescription("Your account");
        Ui.asButton(avatar);
        Feel.whilePressed(avatar, 0.88f, 0, 0);
        avatar.setOnClickListener(v -> showAccount());
        ImageButton theme = look.icon(R.drawable.ic_theme, isLight() ? "Switch to dark theme" : "Switch to light theme", this::switchTheme);
        LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(look.dp(48), look.dp(48));
        beside.setMarginEnd(look.dp(4));
        bar.addView(theme, beside);
        bar.addView(avatar, new LinearLayout.LayoutParams(look.dp(48), look.dp(48)));
        top.addView(bar);
        addRooms(page);
        rooms.setClipChildren(false);
        addCreate(page);
        addJoin(page);

        LinearLayout screen = Ui.column(this);
        screen.addView(centered(top));
        View line = look.rule();
        line.setAlpha(0);
        screen.addView(line, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, look.dp(1)));
        screen.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        // At the top a lifted book may cover the name. Once scrolled, everything passes under it.
        screen.setClipChildren(false);
        scroll.setOnScrollChangeListener((v, x, y, oldX, oldY) -> {
            screen.setClipChildren(y > 0);
            line.setAlpha(Math.min(1, y / (float) look.dp(12)));
        });
        setContentView(screen);

        greet(prefs().getString("me", ""));
        request(api -> api.get("/auth/me"), me -> {
            String who = me.getJSONObject("user").optString("username");
            prefs().edit().putString("me", who).apply();
            greet(who);
        }, e -> {});
        showSaved();
    }

    // ── Account ──────────────────────────────────────────────────────────────

    private void greet(String who) {
        avatar.setText(who.isEmpty() ? "" : who.substring(0, who.offsetByCodePoints(0, 1)).toUpperCase());
    }

    private void showAccount() {
        PopupMenu menu = new PopupMenu(this, avatar);
        String who = prefs().getString("me", "");
        if (!who.isEmpty()) menu.getMenu().add("Signed in as " + who).setEnabled(false);
        menu.getMenu().add("Sign out").setOnMenuItemClickListener(x -> {
            confirm("Sign out?", "You’ll need to sign in again to open your rooms.", "Sign out", () -> signOut(null));
            return true;
        });
        menu.show();
    }

    // ── Rooms ────────────────────────────────────────────────────────────────

    @Override
    void showRooms(List<JSONObject> list) {
        if (list.isEmpty()) {
            TextView detail = look.text("No rooms yet. Create your first one below, or join a friend’s with a code.", 16, Look.REGULAR, R.color.app_muted);
            detail.setGravity(Gravity.CENTER);
            rooms.addView(new BooksView(this));
            rooms.addView(detail, Ui.wide(this, 8));
            return;
        }
        if (list.size() > 1) rooms.addView(new ShelfView(this, look, list, i -> open(list.get(i))), Ui.wide(this, 4));
        LinearLayout top = Ui.row(this);
        top.setPadding(look.dp(4), 0, look.dp(4), 0);
        top.addView(look.heading("Your rooms", 22), Ui.fill());
        TextView all = more("See all", () -> startActivity(new Intent(this, AllRoomsActivity.class)));
        all.setContentDescription("See all rooms");
        top.addView(all);
        rooms.addView(top);
        LinearLayout card = new LinearLayout(this) {
            private final Path edge = new Path();

            @Override
            protected void dispatchDraw(Canvas canvas) {
                edge.rewind();
                edge.addRoundRect(0, 0, getWidth(), getHeight(), look.dp(20), look.dp(20), Path.Direction.CW);
                canvas.save();
                canvas.clipPath(edge);
                super.dispatchDraw(canvas);
                canvas.restore();
            }
        };
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(look.card());
        // The outline goes on top, since a sliding row covers what's under it.
        GradientDrawable outline = look.card();
        outline.setColor(0);
        card.setForeground(outline);
        first = null;
        for (int i = 0; i < Math.min(RECENT, list.size()); i++) {
            if (i > 0) {
                LinearLayout.LayoutParams line = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, look.dp(1));
                line.leftMargin = line.rightMargin = look.dp(14);
                card.addView(look.rule(), line);
            }
            SwipeRow row = swipe(list.get(i));
            if (first == null) first = row;
            card.addView(row);
        }
        if (!prefs().getBoolean("peeked", false)) {
            SwipeRow row = first;
            main.postDelayed(() -> {
                // The list may have been replaced while waiting.
                if (row != first || isDestroyed()) return;
                prefs().edit().putBoolean("peeked", true).apply();
                row.peek();
            }, 1200);
        }
        rooms.addView(card, Ui.wide(this, 0));
    }

    /** A room's row, which slides left to show what can be done with it. */
    private SwipeRow swipe(JSONObject room) {
        SwipeRow[] self = new SwipeRow[1];
        SwipeRow row = self[0] = new SwipeRow(look, row(room), () -> {
            if (opened != null && opened != self[0]) opened.close();
            opened = self[0];
        });
        if (room.optBoolean("joined")) row.addAction("Remove", R.color.app_error_bg, R.color.app_error, () -> forget(room));
        else {
            row.addAction("Invite", R.color.app_primary, R.color.app_on_primary, () -> showInvitations(room.optString("id"), room.optString("name")));
            row.addAction("Delete", R.color.app_error_bg, R.color.app_error, () -> delete(room));
        }
        return row;
    }

    private View row(JSONObject room) {
        LinearLayout row = Ui.row(this), words = Ui.column(this);
        row.setBackground(look.tappable(R.color.app_ink, look.shape(look.color(R.color.app_field), 0, 0), null));
        row.setPadding(look.dp(16), look.dp(5), look.dp(14), look.dp(2));
        BookView book = new BookView(this, room.optString("language"), 40, 0);
        book.setDuplicateParentStateEnabled(true);
        Feel.whilePressed(book, 1.08f, -8, 0);
        row.addView(book);
        words.setPadding(look.dp(12), 0, look.dp(8), 0);
        TextView title = look.text(room.optString("name"), 17, Look.SEMIBOLD, R.color.app_ink);
        title.setMaxLines(2);
        title.setEllipsize(TextUtils.TruncateAt.END);
        words.addView(title);
        words.addView(look.text(Languages.get(this).name(room.optString("language")), 14, Look.REGULAR, R.color.app_muted));
        row.addView(words, Ui.fill());
        ImageView next = image(R.drawable.ic_next, R.color.app_ink);
        next.setDuplicateParentStateEnabled(true);
        Feel.whilePressed(next, 1, 0, look.dp(5));
        row.addView(next, new LinearLayout.LayoutParams(look.dp(24), look.dp(24)));
        Ui.asButton(row);
        row.setOnClickListener(v -> open(room));
        // The same options have a button of their own in All rooms.
        row.setOnLongClickListener(v -> {
            showOptions(row, room);
            return true;
        });
        return row;
    }

    /** The link at the end of a section's title. */
    private TextView more(String label, Runnable action) {
        TextView link = look.link(label, action);
        Drawable next = getDrawable(R.drawable.ic_next).mutate();
        next.setTint(look.color(R.color.app_accent));
        next.setBounds(0, 0, look.dp(16), look.dp(16));
        link.setCompoundDrawablesRelative(null, null, next, null);
        link.setCompoundDrawablePadding(look.dp(2));
        link.setPadding(look.dp(12), 0, 0, 0);
        return link;
    }

    private ImageView image(int drawable, int color) {
        ImageView view = new ImageView(this);
        view.setImageResource(drawable);
        view.setColorFilter(look.color(color));
        return view;
    }

    // ── New room and join ────────────────────────────────────────────────────

    private void addCreate(LinearLayout page) {
        LinearLayout top = Ui.row(this);
        top.setPadding(look.dp(4), 0, look.dp(4), 0);
        TextView heading = look.heading("New room", 22);
        top.addView(heading, Ui.fill());
        top.addView(more("All languages", () -> pickLanguage(picked, languages::show)));
        page.addView(top, Ui.wide(this, 12));

        languages = new Carousel(look, Languages.get(this).listed(), prefs().getString("language", "javascript"), this::choose);
        picked = covered = languages.language();
        // Runs to both edges of the screen.
        LinearLayout.LayoutParams edges = Ui.wide(this, 0);
        edges.leftMargin = edges.rightMargin = -look.dp(16);
        page.addView(languages, edges);
        languages.rollIn();

        name = new Field(look, null, "Room name", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, null, null);
        name.input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(100)});
        heading.setLabelFor(name.input.getId());
        name.onDone(this::create);
        // The picked book sits in the name box, so it's clear what is being made.
        name.input.setPadding(look.dp(52), look.dp(12), look.dp(16), look.dp(12));
        FrameLayout box = new FrameLayout(this);
        box.addView(name.input);
        cover = new FrameLayout(this);
        cover.addView(new BookView(this, covered, 23, 0));
        FrameLayout.LayoutParams start = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.START | Gravity.CENTER_VERTICAL);
        start.leftMargin = look.dp(13);
        box.addView(cover, start);
        page.addView(name.place(box), Ui.wide(this, 12));
        create = look.button("", true, this::create);
        create.setContentDescription("Create room");
        page.addView(create, Ui.wide(this, 12));
        setBusy(false);
    }

    private void addJoin(LinearLayout page) {
        TextView heading = look.heading("Join with a code", 22);
        heading.setPadding(look.dp(4), 0, look.dp(4), 0);
        page.addView(heading, Ui.wide(this, 24));
        code = new Field(look, null, "Room code", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, null, null);
        code.input.setFilters(new InputFilter[]{new InputFilter.AllCaps()});
        code.input.setPadding(look.dp(16), look.dp(12), look.dp(52), look.dp(12));
        heading.setLabelFor(code.input.getId());
        code.onDone(this::join);

        FrameLayout box = new FrameLayout(this);
        box.addView(code.input);
        box.addView(look.icon(R.drawable.ic_paste, "Paste code", this::paste), new FrameLayout.LayoutParams(look.dp(48), look.dp(48), Gravity.END | Gravity.CENTER_VERTICAL));
        LinearLayout line = new LinearLayout(this);
        line.addView(box, Ui.fill());
        join = look.button("Join", false, this::join);
        showReady(false);
        code.input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable s) {
                boolean enough = s.toString().trim().length() >= CODE;
                if (enough == ready) return;
                showReady(enough);
                if (enough) {
                    Feel.pop(join, 0.9f);
                    Feel.tick(join);
                }
            }
        });
        join.setMinimumWidth(look.dp(96));
        LinearLayout.LayoutParams right = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT);
        right.leftMargin = look.dp(10);
        line.addView(join, right);
        page.addView(code.place(line), Ui.wide(this, 12));
    }

    /** Fills the Join button in once the code is long enough. */
    private void showReady(boolean on) {
        ready = on;
        int ink = on ? R.color.app_on_primary : R.color.app_accent;
        join.setTextColor(look.color(ink));
        join.setBackground(look.tappable(ink, on ? look.shape(look.color(R.color.app_primary), 0, 16) : look.shape(0, look.color(R.color.app_accent), 16), look.shape(0xFFFFFFFF, 0, 16)));
    }

    /** Fills in a copied code, also when the whole invitation was copied. */
    private void paste() {
        ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence copied = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).coerceToText(this);
        String found = codeIn(copied == null ? "" : copied.toString());
        if (found.isEmpty()) {
            code.complain("No room code copied yet.");
            Feel.refuse(code);
            return;
        }
        code.input.setText(found);
        code.input.setSelection(code.input.length());
    }

    /** The code in a copied text, or an empty string if it doesn't hold one. */
    static String codeIn(String text) {
        Matcher invitation = Pattern.compile("with code (\\w{4,10})\\b").matcher(text);
        if (invitation.find()) return invitation.group(1);
        return text.trim().matches("[\\w-]{4,10}") ? text.trim() : "";
    }

    /** Selects a language. The book in the name box follows once the row has stopped. */
    private void choose(String key, boolean settled) {
        picked = key;
        if (!settled) return;
        prefs().edit().putString("language", key).apply();
        if (key.equals(covered)) return;
        covered = key;
        Feel.flip(cover, () -> {
            cover.removeAllViews();
            cover.addView(new BookView(this, covered, 23, 0));
        });
    }

    private void create() {
        String title = name.value().trim();
        if (name.complain(title.isEmpty() ? "Give your room a name." : null)) {
            enter(name, api -> api.post("/rooms/create", Api.json("name", title, "language", picked)));
        } else {
            name.input.requestFocus();
            Feel.refuse(name);
        }
    }

    private void join() {
        String value = code.value().trim();
        if (code.complain(value.isEmpty() ? "Enter the code from your invitation." : null)) {
            enter(code, api -> api.post("/rooms/join", Api.json("code", value)));
        } else {
            code.input.requestFocus();
            Feel.refuse(code);
        }
    }

    /** Creates or joins a room, then opens it. Problems are shown under the field. */
    private void enter(Field field, Call call) {
        if (busy) return;
        setBusy(true);
        request(call, reply -> {
            setBusy(false);
            field.input.setText("");
            JSONObject room = reply.getJSONObject("room");
            open(new JSONObject().put("id", room.getString("id")).put("name", room.getString("name")).put("language", room.optString("language")).put("joined", field == code));
        }, e -> {
            setBusy(false);
            field.complain(e.getMessage());
            Feel.refuse(field);
        });
    }

    private void setBusy(boolean on) {
        busy = on;
        for (Button button : new Button[]{create, join}) {
            if (button == null) continue;
            button.setEnabled(!on);
            button.setAlpha(on ? 0.7f : 1);
        }
        SpannableString label = new SpannableString("+  Create room");
        Drawable plus = getDrawable(R.drawable.ic_plus).mutate();
        plus.setTint(look.color(R.color.app_on_primary));
        plus.setBounds(0, 0, look.dp(20), look.dp(20));
        label.setSpan(new ImageSpan(plus, ImageSpan.ALIGN_CENTER), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        create.setText(on ? "One moment…" : label);
    }
}
