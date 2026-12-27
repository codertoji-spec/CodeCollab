package com.codecollab.app;

import android.graphics.drawable.InsetDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.List;

/** Every language as a book with its name beside it. The current one is marked. */
final class LanguageList extends BaseAdapter {
    private final Look look;
    private final List<String> languages;
    private final String current;

    LanguageList(Look look, List<String> languages, String current) {
        this.look = look;
        this.languages = languages;
        this.current = current;
    }

    @Override public int getCount() { return languages.size(); }
    @Override public String getItem(int at) { return languages.get(at); }
    @Override public long getItemId(int at) { return at; }
    // A book can't change its cover, so each row is only reused for its own language.
    @Override public int getViewTypeCount() { return Math.max(1, languages.size()); }
    @Override public int getItemViewType(int at) { return at; }

    @Override
    public View getView(int at, View old, ViewGroup parent) {
        if (old != null) return old;
        String language = languages.get(at);
        boolean marked = language.equals(current);
        LinearLayout row = Ui.row(look.context);
        row.setPadding(look.dp(20), look.dp(4), look.dp(24), look.dp(4));
        BookView book = new BookView(look.context, language, 34, 0);
        Feel.whilePressed(book, 1.06f, -8, 0);
        row.addView(book);
        TextView name = look.text(Languages.get(look.context).name(language), 17, marked ? Look.SEMIBOLD : Look.MEDIUM, marked ? R.color.app_accent : R.color.app_ink);
        name.setPadding(look.dp(14), 0, look.dp(8), 0);
        row.addView(name, Ui.fill());
        if (marked) {
            int tint = look.color(R.color.app_accent) & 0x00FFFFFF | 0x1F000000;
            // Setting a background takes over its padding, so the row's own is kept.
            int left = row.getPaddingLeft(), top = row.getPaddingTop(), right = row.getPaddingRight(), bottom = row.getPaddingBottom();
            row.setBackground(new InsetDrawable(look.shape(tint, 0, 16), look.dp(12), 0, look.dp(12), 0));
            row.setPadding(left, top, right, bottom);
            ImageView check = new ImageView(look.context);
            check.setImageResource(R.drawable.ic_check);
            check.setColorFilter(look.color(R.color.app_accent));
            check.setContentDescription("Selected");
            row.addView(check, new LinearLayout.LayoutParams(look.dp(24), look.dp(24)));
        }
        return row;
    }
}
