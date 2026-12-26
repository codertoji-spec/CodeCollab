package com.codecollab.app;

import android.animation.ObjectAnimator;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** A row that slides left to show buttons behind it. */
final class SwipeRow extends FrameLayout {
    private static final int BUTTON = 84;

    private final Look look;
    private final View front;
    private final LinearLayout actions;
    private final Runnable onOpen;
    private final int slop = ViewConfiguration.get(getContext()).getScaledTouchSlop();
    private VelocityTracker speed;
    private float downX, downY, from;
    private boolean sliding, passed;

    /** Runs onOpen when the row starts to slide, so that another one can close. */
    SwipeRow(Look look, View front, Runnable onOpen) {
        super(look.context);
        this.look = look;
        this.front = front;
        this.onOpen = onOpen;
        actions = new LinearLayout(getContext());
        actions.setVisibility(INVISIBLE);
        addView(actions, new LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.END));
        addView(front);
    }

    void addAction(String label, int fill, int ink, Runnable action) {
        TextView button = look.text(label, 15, Look.SEMIBOLD, ink);
        button.setGravity(Gravity.CENTER);
        button.setBackground(look.tappable(ink, look.shape(look.color(fill), 0, 0), null));
        Ui.asButton(button);
        button.setOnClickListener(v -> {
            close();
            action.run();
        });
        actions.addView(button, new LinearLayout.LayoutParams(look.dp(BUTTON), ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private int reach() { return look.dp(BUTTON) * actions.getChildCount(); }
    boolean isOpen() { return front.getTranslationX() < 0; }
    void close() { settle(0); }

    private void settle(float x) {
        ObjectAnimator animator = ObjectAnimator.ofFloat(front, TRANSLATION_X, front.getTranslationX(), x).setDuration(300);
        animator.setInterpolator(new OvershootInterpolator(x == 0 ? 0 : 1.2f));
        animator.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(android.animation.Animator a) { if (!sliding) actions.setVisibility(isOpen() ? VISIBLE : INVISIBLE); }
        });
        animator.start();
    }

    /** Peeks once, to show that there is something behind. */
    void peek() {
        if (sliding || isOpen()) return;
        actions.setVisibility(VISIBLE);
        ObjectAnimator animator = ObjectAnimator.ofFloat(front, TRANSLATION_X, 0, -look.dp(56), -look.dp(56), 0).setDuration(1100);
        animator.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(android.animation.Animator a) { if (!isOpen()) actions.setVisibility(INVISIBLE); }
        });
        animator.start();
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
            downX = e.getX();
            downY = e.getY();
            from = front.getTranslationX();
            sliding = false;
            // While open, the row itself only closes.
            return isOpen() && downX < getWidth() + from;
        }
        return e.getActionMasked() == MotionEvent.ACTION_MOVE && starts(e);
    }

    private boolean starts(MotionEvent e) {
        float across = e.getX() - downX;
        if (Math.abs(across) <= slop || Math.abs(across) <= Math.abs(e.getY() - downY)) return false;
        sliding = true;
        passed = from < 0;
        downX = e.getX();
        speed = VelocityTracker.obtain();
        actions.setVisibility(VISIBLE);
        getParent().requestDisallowInterceptTouchEvent(true);
        onOpen.run();
        return true;
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_MOVE:
                if (!sliding && !starts(e)) return true;
                speed.addMovement(e);
                float x = Math.min(0, from + e.getX() - downX), most = -reach();
                // Past the buttons it pulls back like a rubber band.
                front.setTranslationX(x < most ? most + (x - most) * 0.25f : x);
                boolean past = x < most / 2;
                if (past != passed) Feel.tick(this);
                passed = past;
                return true;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (!sliding) {
                    close();
                    return true;
                }
                sliding = false;
                speed.computeCurrentVelocity(1000);
                float flick = speed.getXVelocity();
                speed.recycle();
                settle(Math.abs(flick) > look.dp(400) ? flick < 0 ? -reach() : 0 : passed ? -reach() : 0);
                return true;
            default:
                return true;
        }
    }
}
