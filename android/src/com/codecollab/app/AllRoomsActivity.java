package com.codecollab.app;

import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;

import org.json.JSONObject;

/** Every room, in one list. */
public class AllRoomsActivity extends RoomList {
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout screen = Ui.column(this), top = narrow(), page = narrow();
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(look.dp(8), look.dp(8), look.dp(20), look.dp(8));
        top.addView(look.icon(R.drawable.ic_back, "Back", this::finish));
        TextView title = look.heading("All rooms", 24);
        title.setPadding(look.dp(4), 0, 0, 0);
        top.addView(title, Ui.fill());
        screen.addView(centered(top));

        ScrollView scroll = new ScrollView(this);
        page.setPadding(look.dp(20), 0, look.dp(20), look.dp(24));
        addRooms(page);
        scroll.addView(centered(page));
        screen.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(screen);
        showSaved();
    }

    @Override
    void showRooms(List<JSONObject> list) {
        if (list.isEmpty()) {
            rooms.addView(look.text("No rooms yet. Go back to start one or join one.", 16, Look.REGULAR, R.color.app_muted), Ui.wide(this, 16));
            return;
        }
        LinearLayout card = Ui.column(this);
        card.setBackground(look.card());
        card.setClipToOutline(true);
        for (JSONObject room : list) {
            if (card.getChildCount() > 0) {
                LinearLayout.LayoutParams line = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, look.dp(1));
                line.leftMargin = look.dp(72);
                card.addView(look.rule(), line);
            }
            card.addView(row(room));
        }
        rooms.addView(card, Ui.wide(this, 8));
    }

    private View row(JSONObject room) {
        LinearLayout row = Ui.row(this), words = Ui.column(this);
        row.setBackground(look.tappable(R.color.app_ink, null, look.shape(0xFFFFFFFF, 0, 0)));
        row.setPadding(look.dp(12), look.dp(8), look.dp(4), look.dp(8));
        row.addView(new BookView(this, room.optString("language"), 36, 0));
        words.setPadding(look.dp(12), 0, 0, 0);
        TextView title = look.text(room.optString("name"), 17, Look.MEDIUM, R.color.app_ink);
        title.setMaxLines(2);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        words.addView(title);
        words.addView(look.text(detail(room, " · "), 14, Look.REGULAR, R.color.app_muted));
        finishRow(row, words, room);
        return row;
    }
}
