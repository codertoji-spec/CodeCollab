package com.codecollab.app;

import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.view.Gravity;
import android.view.ViewTreeObserver;
import android.widget.SeekBar;

/** The bar under the code that slides long lines left and right. It hides when every line fits. */
final class SideSlider extends SeekBar {
    private final CodeEditor editor;
    private final ViewTreeObserver.OnPreDrawListener watch = () -> {
        follow();
        return true;
    };

    SideSlider(Look look, CodeEditor editor) {
        super(look.context);
        this.editor = editor;
        GradientDrawable thumb = look.shape(look.color(R.color.app_accent), 0, 8);
        thumb.setSize(look.dp(64), look.dp(14));
        LayerDrawable track = new LayerDrawable(new GradientDrawable[]{look.shape(look.color(R.color.app_line) & 0x00FFFFFF | 0x55000000, 0, 3)});
        // The track reaches as far as the ends of the thumb.
        track.setLayerInset(0, -look.dp(32), 0, -look.dp(32), 0);
        track.setLayerHeight(0, look.dp(6));
        track.setLayerGravity(0, Gravity.CENTER_VERTICAL);
        setProgressDrawable(track);
        setThumb(thumb);
        setSplitTrack(false);
        setBackground(null);
        setPadding(look.dp(44), 0, look.dp(44), 0);
        setThumbOffset(look.dp(32));
        setContentDescription("Slide code sideways");
        setVisibility(GONE);
        setOnSeekBarChangeListener(new OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int x, boolean byHand) { if (byHand) editor.slideTo(x); }
            @Override public void onStartTrackingTouch(SeekBar bar) {}
            @Override public void onStopTrackingTouch(SeekBar bar) {}
        });
    }

    /** Matches the bar to where the code is now. */
    void follow() {
        int range = editor.sideways();
        setVisibility(range > 0 ? VISIBLE : GONE);
        if (range != getMax()) setMax(range);
        if (editor.getScrollX() != getProgress()) setProgress(editor.getScrollX());
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        editor.getViewTreeObserver().addOnPreDrawListener(watch);
    }

    @Override
    protected void onDetachedFromWindow() {
        editor.getViewTreeObserver().removeOnPreDrawListener(watch);
        super.onDetachedFromWindow();
    }
}
