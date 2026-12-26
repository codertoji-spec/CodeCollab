package com.codecollab.app;

import android.content.Context;
import android.graphics.Canvas;
import android.view.View;

/** One language book. The language's name is always written next to it. */
final class BookView extends View {
    private final Book book;
    private final float scale, tilt;

    BookView(Context context, String language, float width, float tilt) {
        super(context);
        this.tilt = tilt;
        book = new Book(context, language);
        scale = Ui.dp(context, width) / Book.WIDTH;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    @Override
    protected void onMeasure(int width, int height) {
        // Leaves room for the shadow and for the corners of a tilted book.
        setMeasuredDimension(Math.round((Book.WIDTH + 16 + Math.abs(tilt) * 1.6f) * scale), Math.round((Book.HEIGHT + 22 + Math.abs(tilt)) * scale));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        canvas.translate(getWidth() / 2f, getHeight() / 2f - 3 * scale);
        canvas.rotate(tilt);
        book.draw(canvas, scale, 4);
    }
}
