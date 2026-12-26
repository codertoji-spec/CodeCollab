package com.codecollab.app;

import android.os.Bundle;
import android.text.InputType;
import android.text.format.DateUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.TextView;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Base for screens that list rooms: loading, the saved copy, and what can be done with a room. */
abstract class RoomList extends Screen {
    private static final int REMEMBERED = 50;

    Look look;
    LinearLayout rooms;
    private TextView notice;
    private View retry;
    private boolean loaded;
    private String drawn;

    /** Fills {@link #rooms}, which is empty. The most recently opened rooms come first, then the newest. */
    abstract void showRooms(List<JSONObject> list);

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        look = new Look(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        loadRooms();
    }

    void addRooms(LinearLayout page) {
        notice = look.text("", 15, Look.REGULAR, R.color.app_muted);
        notice.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        page.addView(notice, Ui.wide(this, 16));
        retry = look.link("Try again", this::loadRooms);
        page.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        rooms = Ui.column(this);
        page.addView(rooms);
    }

    /** A column that stays a comfortable width on tablets. */
    LinearLayout narrow() {
        LinearLayout column = new LinearLayout(this) {
            @Override
            protected void onMeasure(int width, int height) {
                super.onMeasure(MeasureSpec.makeMeasureSpec(Math.min(MeasureSpec.getSize(width), look.dp(600)), MeasureSpec.EXACTLY), height);
            }
        };
        column.setOrientation(LinearLayout.VERTICAL);
        return column;
    }

    View centered(View view) {
        FrameLayout box = new FrameLayout(this);
        box.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
        return box;
    }

    // ── Loading ──────────────────────────────────────────────────────────────

    /** The server can take a minute to wake, so this shows what was here last time. */
    void showSaved() {
        if (prefs().getString("rooms", null) != null) refresh();
    }

    private void refresh() {
        List<JSONObject> list = merged(array("rooms"), array("recent"));
        // An unchanged list stays as it is, so nothing jumps under the finger.
        if (list.toString().equals(drawn)) return;
        drawn = list.toString();
        rooms.removeAllViews();
        showRooms(list);
    }

    private JSONArray array(String key) {
        try {
            return new JSONArray(prefs().getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Joined rooms aren't in the server's list, so they come from what this phone remembers. */
    private static List<JSONObject> merged(JSONArray list, JSONArray recent) {
        List<JSONObject> own = new ArrayList<>(), all = new ArrayList<>();
        for (int i = 0; i < list.length(); i++) own.add(list.optJSONObject(i));
        for (int i = 0; i < recent.length(); i++) {
            JSONObject room = recent.optJSONObject(i), current = null;
            for (JSONObject o : own) if (same(o, room)) current = o;
            if (current != null) {
                own.remove(current);
                all.add(current);
            } else if (room.optBoolean("joined")) all.add(room);
        }
        all.addAll(own);
        return all;
    }

    private static boolean same(JSONObject a, JSONObject b) { return a.optString("id").equals(b.optString("id")); }

    /** Moves a room to the front of this phone's history, or takes it out. */
    private void remember(JSONObject room, boolean keep) {
        JSONArray before = array("recent"), after = new JSONArray();
        if (keep) after.put(room);
        for (int i = 0; i < before.length() && after.length() < REMEMBERED; i++) {
            if (!same(before.optJSONObject(i), room)) after.put(before.optJSONObject(i));
        }
        prefs().edit().putString("recent", after.toString()).apply();
    }

    void loadRooms() {
        boolean empty = rooms.getChildCount() == 0;
        loaded = false;
        retry.setVisibility(View.GONE);
        say(empty ? "Loading your rooms…" : null);
        main.postDelayed(() -> {
            if (!isDestroyed() && !loaded) say(empty ? "Waking up the server. This can take about a minute." : "Waking up the server. These are your rooms from last time.");
        }, 5000);
        request(api -> api.get("/rooms/list"), reply -> {
            loaded = true;
            say(null);
            prefs().edit().putString("rooms", reply.getJSONArray("rooms").toString()).apply();
            refresh();
        }, e -> {
            loaded = true;
            say(rooms.getChildCount() == 0 ? e.getMessage() : e.getMessage() + " These are your rooms from last time.");
            retry.setVisibility(View.VISIBLE);
        });
    }

    private void say(String text) {
        notice.setText(text);
        Ui.show(notice, text != null);
    }

    // ── One room ─────────────────────────────────────────────────────────────

    void finishRow(LinearLayout row, View words, JSONObject room) {
        row.addView(words, Ui.fill());
        View[] anchor = new View[1];
        anchor[0] = look.icon(R.drawable.ic_more, "Options for " + room.optString("name"), () -> showOptions(anchor[0], room));
        row.addView(anchor[0]);
        Ui.asButton(row);
        row.setOnClickListener(v -> open(room));
    }

    String detail(JSONObject room, String between) {
        String language = Languages.get(this).name(room.optString("language"));
        if (room.optBoolean("joined")) return language + between + "Joined with a code";
        try {
            long made = Instant.parse(room.optString("created_at")).toEpochMilli(), now = System.currentTimeMillis();
            if (now - made < DateUtils.MINUTE_IN_MILLIS) return language + between + "Created just now";
            return language + between + "Created " + DateUtils.getRelativeTimeSpanString(made, now, DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_MONTH).toString().replaceFirst("^In ", "in ").replaceFirst("^Yesterday", "yesterday");
        } catch (DateTimeParseException e) {
            return language;
        }
    }

    void showOptions(View anchor, JSONObject room) {
        String id = room.optString("id"), title = room.optString("name");
        PopupMenu menu = new PopupMenu(this, anchor);
        if (room.optBoolean("joined")) {
            menu.getMenu().add("Remove from this list").setOnMenuItemClickListener(x -> {
                forget(room);
                return true;
            });
            menu.show();
            return;
        }
        menu.getMenu().add("Invite people").setOnMenuItemClickListener(x -> {
            showInvitations(id, title);
            return true;
        });
        menu.getMenu().add("Rename").setOnMenuItemClickListener(x -> {
            ask("Rename room", title, "Room name", InputType.TYPE_CLASS_TEXT, "Rename", value -> {
                if (!value.trim().isEmpty()) request(api -> api.patch("/rooms/" + id, Api.json("name", value.trim())), r -> loadRooms());
            });
            return true;
        });
        menu.getMenu().add("Delete").setOnMenuItemClickListener(x -> {
            delete(room);
            return true;
        });
        menu.show();
    }

    /** Takes a joined room off this phone's list. */
    void forget(JSONObject room) {
        remember(room, false);
        refresh();
    }

    void delete(JSONObject room) {
        confirm("Delete “" + room.optString("name") + "”?", "This deletes its saved code and snapshots for everyone. It can’t be undone.", "Delete",
                () -> request(api -> api.delete("/rooms/" + room.optString("id")), r -> loadRooms()));
    }

    void open(JSONObject room) {
        remember(room, true);
        openRoom(room.optString("id"), room.optString("name"));
    }
}
