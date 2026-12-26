package com.codecollab.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.graphics.Camera;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.Bundle;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;

import java.util.List;

/** Languages as big books in an endless row, three at a time. The one in the middle is picked. */
final class Carousel extends View {
    interface Listener {
        /** Runs for every book a finger moves through the middle, then once more, with settled set, when the row stops. */
        void onMiddle(String language, boolean settled);
    }

    private static final float BOOK = 90, TALL = 152, SHRINK = 0.3f, TURN = 32, FARTHEST = 9;

    private final float dp = getResources().getDisplayMetrics().density;
    private final List<String> languages;
    private final Book[] books;
    private final Listener listener;
    private final TextPaint label = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final Paint tick = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Camera camera = new Camera();
    private final Matrix matrix = new Matrix();
    private final int ink, accent, ground, slop = ViewConfiguration.get(getContext()).getScaledTouchSlop();
    /** Which book is in the middle. It keeps counting past the end of the list, which starts over there. */
    private float at;
    private int middle;
    private ValueAnimator motion;
    private float hop;
    private VelocityTracker speed;
    private float downX, downY, from;
    private boolean sliding, caught, touched;

    Carousel(Look look, List<String> languages, String picked, Listener listener) {
        super(look.context);
        this.languages = languages;
        this.listener = listener;
        books = new Book[languages.size()];
        at = middle = Math.max(0, languages.indexOf(picked));
        ink = look.color(R.color.app_ink);
        accent = look.color(R.color.app_accent);
        ground = look.color(R.color.app_bg);
        label.setTypeface(getResources().getFont(R.font.space_grotesk));
        label.setFontVariationSettings("'wght' 600");
        label.setTextAlign(Paint.Align.CENTER);
        label.setTextSize(17 * getResources().getDisplayMetrics().scaledDensity);
        setFocusable(true);
        describe();
    }

    String language() { return languages.get(Math.floorMod(middle, languages.size())); }
    private float page() { return getWidth() / 3f; }

    private void describe() { setContentDescription("Language: " + Languages.get(getContext()).name(language())); }

    @Override
    protected void onMeasure(int width, int height) {
        setMeasuredDimension(getDefaultSize(0, width), Math.round(TALL * dp + label.getFontSpacing() + 6 * dp));
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    @Override
    protected void onDraw(Canvas canvas) {
        int near = Math.round(at);
        // The outer books first, so the middle one is always on top.
        for (int away = 2; away >= 0; away--) {
            draw(canvas, near - away);
            if (away > 0) draw(canvas, near + away);
        }
    }

    private void draw(Canvas canvas, int i) {
        float off = i - at, far = Math.abs(off), near = 1 - Math.min(1, far);
        // Three books show. A fourth only fades in while the row moves.
        float seen = Math.min(1, (1.5f - far) * 2.5f);
        if (seen <= 0) return;
        int which = Math.floorMod(i, books.length);
        if (books[which] == null) books[which] = new Book(getContext(), languages.get(which));
        float scale = 1 - SHRINK * (1 - near), x = getWidth() / 2f + off * page(), y = TALL * dp / 2;
        if (seen < 1) canvas.saveLayerAlpha(x - page(), 0, x + page(), getHeight(), Math.round(seen * 255));
        else canvas.save();

        canvas.save();
        float up = near * hop;
        canvas.translate(x, y + (1 - near) * 10 * dp - up * 14 * dp);
        camera.save();
        camera.setLocation(0, 0, -14);
        camera.rotateY(-Math.max(-1, Math.min(1, off)) * TURN);
        camera.getMatrix(matrix);
        camera.restore();
        canvas.concat(matrix);
        canvas.rotate(up * -8);
        books[which].draw(canvas, BOOK / Book.WIDTH * dp * scale, 4);
        canvas.restore();

        // The tick shrinks away as soon as its book leaves the middle.
        float size = Math.max(0, 1 - far * 4);
        if (size > 0) {
            canvas.save();
            canvas.translate(x + (BOOK / 2 - 2) * dp, y - (BOOK * Book.HEIGHT / Book.WIDTH / 2 - 2) * dp - up * 14 * dp);
            canvas.scale(size * dp, size * dp);
            tick.setStyle(Paint.Style.FILL);
            tick.setColor(ground);
            canvas.drawCircle(0, 0, 15, tick);
            tick.setColor(accent);
            canvas.drawCircle(0, 0, 12.5f, tick);
            tick.setStyle(Paint.Style.STROKE);
            tick.setStrokeWidth(2.4f);
            tick.setStrokeCap(Paint.Cap.ROUND);
            tick.setStrokeJoin(Paint.Join.ROUND);
            tick.setColor(ground);
            Path mark = new Path();
            mark.moveTo(-5, 0.5f);
            mark.lineTo(-1.5f, 4);
            mark.lineTo(5.5f, -4);
            canvas.drawPath(mark, tick);
            canvas.restore();
        }

        canvas.translate(x, TALL * dp - label.ascent());
        float small = 0.8f + 0.2f * near;
        canvas.scale(small, small);
        label.setColor(near > 0.5f ? accent : ink);
        canvas.drawText(TextUtils.ellipsize(Languages.get(getContext()).name(languages.get(which)), label, (page() - 6 * dp) / small, TextUtils.TruncateAt.END).toString(), 0, 0, label);
        canvas.restore();
    }

    // ── Moving ───────────────────────────────────────────────────────────────

    private void moveTo(float position) {
        at = position;
        int now = Math.round(at);
        if (now != middle) {
            middle = now;
            // Books that only pass by on the way to another one aren't picks.
            if (touched) {
                Feel.tick(this);
                listener.onMiddle(language(), false);
            }
        }
        invalidate();
    }

    private void stop() {
        if (motion != null) motion.cancel();
        motion = null;
    }

    private void settle(int target, boolean spring) {
        stop();
        float distance = Math.abs(target - at);
        ValueAnimator run = motion = ValueAnimator.ofFloat(at, target).setDuration(Math.round(Math.min(1000, 320 + 130 * distance)));
        run.setInterpolator(spring && distance < 2 ? new OvershootInterpolator(1.1f) : new DecelerateInterpolator(1.8f));
        run.addUpdateListener(a -> moveTo((float) a.getAnimatedValue()));
        run.addListener(new AnimatorListenerAdapter() {
            private boolean cancelled;
            @Override public void onAnimationCancel(Animator a) { cancelled = true; }
            @Override public void onAnimationEnd(Animator a) {
                if (cancelled) return;
                // Counting starts again near zero, which looks the same.
                at = middle = Math.floorMod(target, languages.size());
                describe();
                listener.onMiddle(language(), true);
                invalidate();
            }
        });
        run.start();
    }

    /** Turns to a language the short way round. */
    void show(String language) {
        int to = languages.indexOf(language), size = languages.size();
        if (to < 0) return;
        int steps = Math.floorMod(to - middle, size);
        touched = false;
        settle(middle + (steps > size / 2 ? steps - size : steps), true);
    }

    /** Rolls in once, which also shows that the row can move. */
    void rollIn() {
        if (!ValueAnimator.areAnimatorsEnabled()) return;
        int target = middle;
        at = target + 2.4f;
        settle(target, false);
    }

    private void hop() {
        ValueAnimator jump = ValueAnimator.ofFloat(0, 1, 0, 0.25f, 0).setDuration(520);
        jump.addUpdateListener(a -> {
            hop = (float) a.getAnimatedValue();
            invalidate();
        });
        jump.start();
        Feel.tick(this);
    }

    // ── Touch ────────────────────────────────────────────────────────────────

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                caught = motion != null && motion.isRunning();
                stop();
                touched = true;
                sliding = false;
                downX = e.getX();
                downY = e.getY();
                from = at;
                if (speed != null) speed.recycle();
                speed = VelocityTracker.obtain();
                speed.addMovement(e);
                return true;
            case MotionEvent.ACTION_MOVE:
                speed.addMovement(e);
                float across = Math.abs(e.getX() - downX);
                if (!sliding && across > slop && across > Math.abs(e.getY() - downY)) {
                    sliding = true;
                    downX = e.getX();
                    getParent().requestDisallowInterceptTouchEvent(true);
                }
                if (sliding) moveTo(from - (e.getX() - downX) / page());
                return true;
            case MotionEvent.ACTION_UP:
                speed.addMovement(e);
                if (sliding) {
                    speed.computeCurrentVelocity(1000);
                    // A flick rolls on past several books.
                    float roll = Math.max(-FARTHEST, Math.min(FARTHEST, -speed.getXVelocity() / page() * 0.28f));
                    settle(Math.round(at + roll), true);
                } else if (caught) settle(Math.round(at), true);
                else {
                    int side = Math.round((e.getX() - getWidth() / 2f) / page());
                    if (side == 0) performClick();
                    else settle(middle + side, true);
                }
                return true;
            case MotionEvent.ACTION_CANCEL:
                settle(Math.round(at), true);
                return true;
            default:
                return super.onTouchEvent(e);
        }
    }

    @Override
    public boolean performClick() {
        super.performClick();
        hop();
        return true;
    }

    @Override
    protected void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        stop();
    }

    // Screen readers move through it like a slider.
    @Override
    public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
        super.onInitializeAccessibilityNodeInfo(info);
        info.setClassName("android.widget.SeekBar");
        info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD);
        info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD);
    }

    @Override
    public boolean performAccessibilityAction(int action, Bundle arguments) {
        if (action != AccessibilityNodeInfo.ACTION_SCROLL_FORWARD && action != AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) return super.performAccessibilityAction(action, arguments);
        settle(middle + (action == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD ? 1 : -1), true);
        return true;
    }
}
