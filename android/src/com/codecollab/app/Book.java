package com.codecollab.app;

import android.content.Context;
import android.content.res.TypedArray;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.Drawable;

/** Draws a language as a closed book. The website gives each language the same cover. */
final class Book {
    static final float WIDTH = 60, HEIGHT = 80;
    private static final float PAGES = 6;

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int cover, ink;
    private final Drawable mark;
    private final String letters;

    Book(Context context, String language) { this(context, language, coverOf(context, language)); }

    Book(Context context, String language, int cover) {
        this.cover = cover;
        ink = Color.luminance(cover) > 0.2f ? 0xFF181819 : 0xFFFFF9E8;
        int id = context.getResources().getIdentifier("mark_" + language, "drawable", context.getPackageName());
        mark = id == 0 ? null : context.getDrawable(id).mutate();
        if (mark != null) mark.setTint(ink);
        String name = Languages.get(context).name(language);
        letters = name.length() <= 3 ? name : name.substring(0, 2);
        paint.setTypeface(context.getResources().getFont(R.font.space_grotesk));
        paint.setFontVariationSettings("'wght' 600");
        paint.setTextAlign(Paint.Align.CENTER);
    }

    private static int coverOf(Context context, String language) {
        TypedArray covers = context.getResources().obtainTypedArray(R.array.covers);
        int at = Math.max(0, Languages.get(context).listed().indexOf(language));
        int color = covers.getColor(at % covers.length(), 0);
        covers.recycle();
        return color;
    }

    /** Draws the book centered on the origin. One unit is 1/60 of its width. */
    void draw(Canvas canvas, float scale, float markX) {
        canvas.save();
        canvas.scale(scale, scale);
        float w = WIDTH / 2, h = HEIGHT / 2, front = h - PAGES;
        // Back cover, page edges, then the front cover.
        paint.setColor(shade(cover));
        paint.setShadowLayer(8, 0, 5, 0x4D19140A);
        canvas.drawRoundRect(-w, -h, w, h, 5, 5, paint);
        paint.clearShadowLayer();
        paint.setColor(0xFFFFF6E2);
        canvas.drawRoundRect(-w + 3, front - 3, w - 1, h - 1.5f, 2, 2, paint);
        paint.setColor(0xFFD3C6AE);
        for (float y = front + 1.5f; y < h - 2; y += 1.6f) canvas.drawRect(-w + 4, y, w - 2, y + 0.5f, paint);
        paint.setColor(cover);
        canvas.drawRoundRect(-w, -h, w, front, 5, 5, paint);
        paint.setColor(0x33000000);
        canvas.drawRect(-w + 6, -h, -w + 7.5f, front, paint);
        paint.setColor(0x26FFFFFF);
        canvas.drawRect(-w + 7.5f, -h, -w + 8.5f, front, paint);

        canvas.translate(markX, -PAGES / 2);
        if (mark == null) {
            paint.setColor(ink);
            paint.setTextSize(letters.length() > 2 ? 17 : 24);
            canvas.drawText(letters, 0, letters.length() > 2 ? 6 : 8, paint);
        } else {
            // Vector marks are drawn large, then shrunk, so they stay sharp.
            float wide = mark.getIntrinsicWidth(), tall = mark.getIntrinsicHeight(), shrink = 28 / Math.max(wide, tall);
            canvas.scale(shrink, shrink);
            mark.setBounds(Math.round(-wide / 2), Math.round(-tall / 2), Math.round(wide / 2), Math.round(tall / 2));
            mark.draw(canvas);
        }
        canvas.restore();
    }

    private static int shade(int color) {
        return Color.rgb((int) (Color.red(color) * 0.72f), (int) (Color.green(color) * 0.72f), (int) (Color.blue(color) * 0.72f));
    }
}
