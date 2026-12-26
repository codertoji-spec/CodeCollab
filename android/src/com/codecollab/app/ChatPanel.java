package com.codecollab.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.MimeTypeMap;
import android.widget.EditText;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.codecollab.app.sync.RoomSession;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.FormatStyle;
import java.util.Locale;
import java.util.Set;

import org.json.JSONException;
import org.json.JSONObject;

/** Room chat with file attachments and links to lines of code. */
final class ChatPanel extends LinearLayout {
    interface Host {
        RoomSession session();
        void pickFile();
        void closeChat();
        /** Describes the current editor line, or returns null. */
        JSONObject currentLine();
        void openLine(JSONObject link);
        int colorOf(String person);
    }

    private static final int MAX_FILE = 256 * 1024;

    private final Screen screen;
    private final Host host;
    private final Look look;
    private final LinearLayout feed, drafts;
    private final ScrollView scroll;
    private final TextView typing, notice, title, empty;
    private final EditText input;
    private final ImageButton send;
    private JSONObject file, line;
    private boolean sending;

    ChatPanel(Screen screen, Host host) {
        super(screen);
        this.screen = screen;
        this.host = host;
        setOrientation(VERTICAL);
        look = new Look(screen);
        setBackgroundColor(look.color(R.color.app_bg));
        setClickable(true);

        LinearLayout top = Ui.row(screen);
        top.setPadding(dp(16), dp(4), dp(4), dp(4));
        title = look.heading("Chat", 24);
        top.addView(title, Ui.fill());
        top.addView(look.icon(R.drawable.ic_close, "Close chat", host::closeChat));
        addView(top);

        scroll = new ScrollView(screen);
        scroll.setFillViewport(true);
        feed = Ui.column(screen);
        feed.setPadding(dp(16), dp(8), dp(16), dp(8));
        empty = look.text("No messages yet. Say hello, or link a line of code to talk about it.", 16, Look.REGULAR, R.color.app_muted);
        empty.setGravity(Gravity.CENTER);
        feed.addView(empty, Ui.wide(screen, 48));
        scroll.addView(feed);
        addView(scroll, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        // Keep the newest message visible when the keyboard opens.
        scroll.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> { if (b != ob) toEnd(); });

        typing = look.text("", 13, Look.REGULAR, R.color.app_muted);
        typing.setPadding(dp(16), 0, dp(16), dp(4));
        typing.setVisibility(GONE);
        addView(typing);
        notice = look.text("", 14, Look.REGULAR, R.color.app_error);
        notice.setPadding(dp(16), 0, dp(16), dp(4));
        notice.setVisibility(GONE);
        addView(notice);
        drafts = Ui.column(screen);
        drafts.setPadding(dp(16), 0, dp(16), 0);
        addView(drafts);

        LinearLayout composer = Ui.row(screen);
        composer.setPadding(dp(4), dp(4), dp(4), dp(8));
        composer.addView(look.icon(R.drawable.ic_attach, "Attach a file up to 256 KB", host::pickFile));
        composer.addView(look.icon(R.drawable.ic_link, "Link the current code line", () -> {
            line = host.currentLine();
            showDrafts();
        }));
        input = new EditText(screen);
        input.setHint("Message");
        look.box(input);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setMaxLines(4);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(500)});
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}

            @Override
            public void afterTextChanged(Editable s) {
                host.session().typing(!s.toString().trim().isEmpty());
                update();
            }
        });
        composer.addView(input, Ui.fill());
        send = look.icon(R.drawable.ic_send, "Send", this::send);
        composer.addView(send);
        addView(composer);
        update();
    }

    private int dp(float value) { return Ui.dp(getContext(), value); }

    private void toEnd() { scroll.post(() -> scroll.scrollTo(0, feed.getHeight())); }

    private void update() {
        send.setEnabled(!sending && (file != null || line != null || !input.getText().toString().trim().isEmpty()));
    }

    void setOnline(int people) { title.setText(people > 0 ? "Chat · " + people + " online" : "Chat"); }

    void setTyping(Set<String> names) {
        typing.setText(String.join(", ", names) + (names.size() == 1 ? " is typing…" : " are typing…"));
        Ui.show(typing, !names.isEmpty());
    }

    private void say(String text) {
        notice.setText(text);
        Ui.show(notice, text != null);
    }

    // ── Sending ──────────────────────────────────────────────────────────────

    private void send() {
        String text = input.getText().toString().trim();
        if (sending || (text.isEmpty() && file == null && line == null)) return;
        JSONObject message = Api.json("message", text);
        try {
            if (file != null) message.put("attachment", file);
            if (line != null) message.put("codeLink", line);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        sending = true;
        update();
        host.session().chat(message, error -> {
            sending = false;
            say(error);
            if (error == null) {
                input.setText("");
                file = line = null;
                showDrafts();
            }
            update();
        });
    }

    /** Reads a picked file into the next message. */
    void attach(Uri uri) {
        Screen.BACKGROUND.execute(() -> {
            JSONObject picked = null;
            String error = null;
            try {
                picked = read(uri);
                if (picked == null) error = "Choose a non-empty file up to 256 KB.";
            } catch (IOException | RuntimeException e) {
                error = "Couldn’t read that file.";
            }
            JSONObject result = picked;
            String problem = error;
            screen.main.post(() -> {
                say(problem);
                if (result != null) file = result;
                showDrafts();
            });
        });
    }

    private JSONObject read(Uri uri) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        String name = "file";
        try (android.database.Cursor c = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
        }
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("No data");
            byte[] buffer = new byte[16384];
            for (int n; (n = in.read(buffer)) > 0; ) {
                bytes.write(buffer, 0, n);
                if (bytes.size() > MAX_FILE) return null;
            }
        }
        if (bytes.size() == 0) return null;
        JSONObject out = Api.json("name", name, "data", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
        String type = resolver.getType(uri);
        if (type != null && type.startsWith("image/")) {
            try {
                out.put("type", type);
            } catch (JSONException e) {
                throw new IOException(e);
            }
        }
        return out;
    }

    private void showDrafts() {
        drafts.removeAllViews();
        if (file != null) drafts.addView(draft(R.drawable.ic_attach, file.optString("name"), () -> {
            file = null;
            showDrafts();
        }), Ui.wide(getContext(), 4));
        if (line != null) drafts.addView(draft(R.drawable.ic_link, label(line), () -> {
            line = null;
            showDrafts();
        }), Ui.wide(getContext(), 4));
        update();
    }

    /** Something that goes along with the next message. Tapping it takes it off. */
    private View draft(int icon, String text, Runnable remove) {
        TextView chip = chip(icon, text, R.color.app_ink, remove);
        chip.setContentDescription("Remove " + text);
        android.graphics.drawable.Drawable close = getContext().getDrawable(R.drawable.ic_close).mutate();
        close.setTint(look.color(R.color.app_muted));
        close.setBounds(0, 0, dp(16), dp(16));
        chip.setCompoundDrawablesRelative(chip.getCompoundDrawablesRelative()[0], null, close, null);
        return chip;
    }

    private TextView chip(int icon, String text, int ink, Runnable action) {
        TextView chip = look.text(text, 14, Look.MEDIUM, ink);
        chip.setGravity(Gravity.CENTER_VERTICAL);
        chip.setMinHeight(dp(44));
        chip.setPadding(dp(12), 0, dp(12), 0);
        chip.setBackground(look.tappable(ink, look.shape(0, look.color(ink) & 0x00FFFFFF | 0x66000000, 12), look.shape(0xFFFFFFFF, 0, 12)));
        look.lead(chip, icon, 18);
        Ui.asButton(chip);
        Feel.press(chip);
        chip.setOnClickListener(v -> action.run());
        return chip;
    }

    private String label(JSONObject link) {
        return Languages.get(getContext()).name(link.optString("language")) + " · line " + link.optInt("line");
    }

    // ── Messages ─────────────────────────────────────────────────────────────

    void addNotice(String text) {
        TextView view = look.text(text, 13, Look.REGULAR, R.color.app_muted);
        view.setGravity(android.view.Gravity.CENTER);
        add(view);
    }

    void addMessage(JSONObject message, boolean mine) {
        LinearLayout box = Ui.column(getContext());
        box.setPadding(dp(12), dp(8), dp(12), dp(8));
        int ink = mine ? R.color.app_on_primary : R.color.app_ink;
        box.setBackground(mine ? look.shape(look.color(R.color.app_primary), 0, 18) : look.card());
        String time = "";
        try {
            time = " · " + DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withZone(ZoneId.systemDefault()).format(Instant.parse(message.optString("timestamp")));
        } catch (DateTimeParseException ignored) {
            // Show the message without a time.
        }
        LinearLayout from = Ui.row(getContext());
        if (!mine) {
            LayoutParams gap = new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            gap.rightMargin = dp(6);
            from.addView(look.initial(message.optString("username"), host.colorOf(message.optString("socketId")), 20), gap);
        }
        from.addView(look.text((mine ? "You" : message.optString("username")) + time, 13, Look.MEDIUM, mine ? ink : R.color.app_muted));
        box.addView(from);
        String text = message.optString("message");
        if (!text.isEmpty()) {
            TextView body = look.text(text, 16, Look.REGULAR, ink);
            body.setTextIsSelectable(true);
            box.addView(body, Ui.wide(getContext(), 2));
        }
        JSONObject link = message.optJSONObject("codeLink");
        if (link != null) box.addView(chip(R.drawable.ic_link, label(link), ink, () -> host.openLine(link)), Ui.wide(getContext(), 6));
        JSONObject attachment = message.optJSONObject("attachment");
        if (attachment != null) addAttachment(box, attachment, ink);
        LayoutParams params = add(box);
        // Your own messages stand on the right.
        params.width = ViewGroup.LayoutParams.WRAP_CONTENT;
        params.gravity = mine ? Gravity.END : Gravity.START;
        params.leftMargin = mine ? dp(48) : 0;
        params.rightMargin = mine ? 0 : dp(48);
        if (getVisibility() == VISIBLE) Feel.pop(box, 0.85f);
    }

    private LayoutParams add(View view) {
        LayoutParams params = Ui.wide(getContext(), 8);
        feed.addView(view, params);
        Ui.show(empty, false);
        if (feed.getChildCount() > 101) feed.removeViewAt(1);
        toEnd();
        return params;
    }

    private void addAttachment(LinearLayout box, JSONObject attachment, int ink) {
        String name = attachment.optString("name", "file");
        byte[] bytes;
        try {
            bytes = Base64.decode(attachment.optString("data"), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return;
        }
        ImageView image = new ImageView(getContext());
        image.setAdjustViewBounds(true);
        image.setMaxHeight(dp(240));
        image.setContentDescription(name);
        image.setVisibility(GONE);
        box.addView(image, Ui.wide(getContext(), 6));
        box.addView(chip(R.drawable.ic_download, name, ink, () -> save(name, bytes)), Ui.wide(getContext(), 6));
        Screen.BACKGROUND.execute(() -> {
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            if (options.outWidth <= 0) return;
            options.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(options.outWidth, options.outHeight) / 1024));
            options.inJustDecodeBounds = false;
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            if (bitmap != null) screen.main.post(() -> {
                image.setImageBitmap(bitmap);
                image.setVisibility(VISIBLE);
                toEnd();
            });
        });
    }

    private void save(String name, byte[] bytes) {
        Screen.BACKGROUND.execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            int dot = name.lastIndexOf('.');
            String type = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot + 1).toLowerCase(Locale.ROOT));
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name);
            values.put(MediaStore.Downloads.MIME_TYPE, type == null ? "application/octet-stream" : type);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri target = null;
            String result;
            try {
                target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (target == null) throw new IOException("No download location");
                try (OutputStream out = resolver.openOutputStream(target)) {
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(target, values, null, null);
                result = "Saved to Downloads: " + name;
            } catch (IOException | RuntimeException e) {
                if (target != null) resolver.delete(target, null, null);
                result = "Couldn’t save " + name;
            }
            String text = result;
            screen.main.post(() -> screen.toast(text));
        });
    }
}
