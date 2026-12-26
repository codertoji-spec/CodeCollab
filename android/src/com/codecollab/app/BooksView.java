package com.codecollab.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.view.View;
import android.view.animation.OvershootInterpolator;

/** Three language books, the same emblem as the website's sign-in page. */
final class BooksView extends View {
    private final float dp = getResources().getDisplayMetrics().density;
    private final Book[] books = {new Book(getContext(), "javascript"), new Book(getContext(), "python"), new Book(getContext(), "cpp", 0xFFB63C21)};
    private float open = 1;

    BooksView(Context context) {
        super(context);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    /** Fans the books out once. Skipped when the phone's animations are turned off. */
    void fanOut() {
        if (!ValueAnimator.areAnimatorsEnabled()) return;
        ValueAnimator animator = ValueAnimator.ofFloat(0, 1).setDuration(520);
        animator.setInterpolator(new OvershootInterpolator(1.4f));
        animator.addUpdateListener(a -> {
            open = (float) a.getAnimatedValue();
            invalidate();
        });
        open = 0;
        animator.start();
    }

    @Override
    protected void onMeasure(int width, int height) {
        setMeasuredDimension(getDefaultSize(0, width), Math.round(124 * dp));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        for (int i : new int[]{0, 2, 1}) {
            int side = i - 1;
            canvas.save();
            canvas.translate(getWidth() / 2f + side * 53 * dp * open, getHeight() / 2f + (side == 0 ? -10 : 0) * dp);
            canvas.rotate(side * 16 * open);
            // The outer marks sit away from the middle book, which overlaps them.
            books[i].draw(canvas, dp, side < 0 ? -2 : 4);
            canvas.restore();
        }
    }
}
