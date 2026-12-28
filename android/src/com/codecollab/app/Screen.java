package com.codecollab.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Handler;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.view.View;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Toast;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONException;
import org.json.JSONObject;

/** Base for all screens: stored session, background API calls and small dialogs. */
abstract class Screen extends Activity {
    static final String SERVER = "https://codecollab-gcgs.onrender.com";
    static final String SITE_HOST = "code-collab-woad.vercel.app";
    static final ExecutorService BACKGROUND = Executors.newCachedThreadPool();

    interface Call { JSONObject run(Api api) throws Api.Failure; }
    interface Done<T> { void run(T value) throws JSONException; }

    final Handler main = new Handler(Looper.getMainLooper());

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Configuration change = new Configuration();
        // Zero leaves the phone's text size alone.
        change.fontScale = 0;
        Configuration now = base.getResources().getConfiguration();
        String theme = base.getSharedPreferences("session", MODE_PRIVATE).getString("theme", null);
        // Until the theme button is used, the app follows the phone.
        if (theme != null) change.uiMode = now.uiMode & ~Configuration.UI_MODE_NIGHT_MASK
                | (theme.equals("light") ? Configuration.UI_MODE_NIGHT_NO : Configuration.UI_MODE_NIGHT_YES);
        hold(change, now);
        applyOverrideConfiguration(change);
    }

    /** Lets a screen keep more of the phone's settings as they were when it opened. */
    void hold(Configuration change, Configuration now) {}

    boolean isLight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) != Configuration.UI_MODE_NIGHT_YES;
    }

    /** Switches between the cream light theme and the dark one. */
    void switchTheme() {
        prefs().edit().putString("theme", isLight() ? "dark" : "light").apply();
        recreate();
    }

    SharedPreferences prefs() { return getSharedPreferences("session", MODE_PRIVATE); }
    String token() { return prefs().getString("token", null); }

    void request(Call call, Done<JSONObject> ok, Done<Api.Failure> failed) {
        String token = token();
        BACKGROUND.execute(() -> {
            JSONObject value = null;
            Api.Failure failure = null;
            try {
                value = call.run(new Api(SERVER, token));
            } catch (Api.Failure e) {
                failure = e;
            }
            JSONObject result = value;
            Api.Failure error = failure;
            main.post(() -> {
                if (isDestroyed()) return;
                try {
                    if (error == null) ok.run(result);
                    else if (token != null && (error.status == 401 || error.getMessage().equals("Invalid or expired token"))) signOut("Your session expired. Sign in again.");
                    else failed.run(error);
                } catch (JSONException e) {
                    toast("The server sent an unexpected reply. Try again.");
                }
            });
        });
    }

    void request(Call call, Done<JSONObject> ok) { request(call, ok, e -> toast(e.getMessage())); }

    void signOut(String reason) {
        prefs().edit().remove("token").remove("rooms").remove("last").remove("recent").remove("me").apply();
        if (reason != null) toast(reason);
        startActivity(new Intent(this, AuthActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }

    void openRoom(String id, String name) {
        startActivity(new Intent(this, RoomActivity.class).putExtra("id", id).putExtra("name", name));
    }

    void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    /** Dialogs share the light or dark look of the sign-in and home screens. */
    AlertDialog.Builder dialog() { return new AlertDialog.Builder(new ContextThemeWrapper(this, R.style.BookTheme)); }

    void confirm(String title, String message, String action, Runnable run) {
        dialog().setTitle(title).setMessage(message)
                .setPositiveButton(action, (d, w) -> run.run()).setNegativeButton("Cancel", null).show();
    }

    void ask(String title, String value, String hint, int inputType, String action, java.util.function.Consumer<String> run) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setInputType(inputType);
        new Look(this).box(field);
        field.setText(value);
        field.setSelection(field.length());
        dialog().setTitle(title).setView(padded(field))
                .setPositiveButton(action, (d, w) -> run.accept(field.getText().toString()))
                .setNegativeButton("Cancel", null).show();
        field.requestFocus();
    }

    View padded(View view) {
        FrameLayout box = new FrameLayout(this);
        int p = Ui.dp(this, 20);
        box.setPadding(p, p / 2, p, 0);
        box.addView(view);
        return box;
    }

    void copy(String label, String text) {
        getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText(label, text));
        // Android 13 and later show their own confirmation.
        if (android.os.Build.VERSION.SDK_INT < 33) toast("Copied");
    }

    void pickLanguage(String current, java.util.function.Consumer<String> picked) {
        java.util.List<String> keys = Languages.get(this).listed();
        Look look = new Look(this);
        android.widget.TextView title = look.heading("Language", 22);
        title.setPadding(look.dp(24), look.dp(20), look.dp(24), look.dp(12));
        int now = keys.indexOf(current);
        AlertDialog box = dialog().setCustomTitle(title)
                .setSingleChoiceItems(new LanguageList(look, keys, current), now, (d, i) -> {
                    d.dismiss();
                    picked.accept(keys.get(i));
                }).setNegativeButton("Cancel", null).create();
        box.getListView().setDivider(null);
        box.show();
        // Opens at the current language, with a few others above it.
        box.getListView().setSelectionFromTop(now, look.dp(130));
    }

    /** Shows a room's invitation codes. Only its creator can see them. */
    void showInvitations(String roomId, String roomName) {
        request(api -> api.get("/rooms/" + roomId + "/invitations"), codes -> {
            LinearLayout box = Ui.column(this);
            int p = Ui.dp(this, 20);
            box.setPadding(p, p / 2, p, 0);
            addCode(box, roomName, "Can edit", codes.getString("room_code"));
            addCode(box, roomName, "View only", codes.getString("view_code"));
            dialog().setTitle("Invite to " + roomName).setView(box)
                    .setPositiveButton("Done", null)
                    .setNeutralButton("Replace codes", (d, w) -> confirm("Replace both codes?",
                            "The old codes will stop working. Existing members keep their access.", "Replace",
                            () -> request(api -> api.post("/rooms/" + roomId + "/invitations",
                                    Api.json("expectedViewCode", codes.optString("view_code"))), x -> showInvitations(roomId, roomName))))
                    .show();
        }, e -> toast(e.status == 404 ? "Only the room’s creator can see its invitation codes." : e.getMessage()));
    }

    private void addCode(LinearLayout box, String roomName, String label, String code) {
        Look look = new Look(this);
        LinearLayout row = Ui.row(this), words = Ui.column(this);
        words.addView(look.text(label, 14, Look.REGULAR, R.color.app_muted));
        android.widget.TextView value = look.text(code, 22, Look.REGULAR, R.color.app_ink);
        value.setTypeface(android.graphics.Typeface.MONOSPACE);
        words.addView(value);
        row.addView(words, Ui.fill());
        row.addView(codeLink(look, "Copy", () -> copy("Room code", code)));
        row.addView(codeLink(look, "Share", () -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, "Join my CodeCollab room “" + roomName + "” with code " + code + "\nhttps://" + SITE_HOST + "/dashboard"), null))));
        box.addView(row, Ui.wide(this, 8));
    }

    private View codeLink(Look look, String label, Runnable action) {
        android.widget.TextView link = look.link(label, action);
        link.setPadding(look.dp(10), 0, look.dp(10), 0);
        return link;
    }
}
