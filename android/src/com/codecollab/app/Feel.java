package com.codecollab.app;

import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.StateListAnimator;
import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;

/** How things answer a touch. The phone's own settings can turn off both the motion and the vibration. */
final class Feel {
    private static final int[] PRESSED = {android.R.attr.state_pressed}, OTHERWISE = {};

    private Feel() {}

    /** Sinks a little under the finger and springs back. */
    static void press(View view) { whilePressed(view, 0.95f, 0, 0); }

    /** Changes a view while it, or the row it copies its state from, is held down. */
    static void whilePressed(View view, float scale, float degrees, float shift) {
        StateListAnimator states = new StateListAnimator();
        states.addState(PRESSED, move(view, 110, scale, degrees, shift));
        states.addState(OTHERWISE, move(view, 320, 1, 0, 0));
        view.setStateListAnimator(states);
    }

    private static ObjectAnimator move(View view, int time, float scale, float degrees, float shift) {
        ObjectAnimator animator = ObjectAnimator.ofPropertyValuesHolder(view, PropertyValuesHolder.ofFloat(View.SCALE_X, scale), PropertyValuesHolder.ofFloat(View.SCALE_Y, scale),
                PropertyValuesHolder.ofFloat(View.ROTATION, degrees), PropertyValuesHolder.ofFloat(View.TRANSLATION_X, shift)).setDuration(time);
        animator.setInterpolator(time < 200 ? new DecelerateInterpolator() : new OvershootInterpolator(3));
        return animator;
    }

    /** A book hops off the shelf when it's picked. */
    static void hop(View view) {
        float up = -9 * view.getResources().getDisplayMetrics().density;
        ObjectAnimator.ofPropertyValuesHolder(view, PropertyValuesHolder.ofFloat(View.TRANSLATION_Y, 0, up, 0, up * 0.25f, 0),
                PropertyValuesHolder.ofFloat(View.ROTATION, 0, -9, 5, -2, 0)).setDuration(520).start();
    }

    /** Pops in from nothing. */
    static void pop(View view, float from) {
        ObjectAnimator animator = ObjectAnimator.ofPropertyValuesHolder(view, PropertyValuesHolder.ofFloat(View.SCALE_X, from, 1), PropertyValuesHolder.ofFloat(View.SCALE_Y, from, 1)).setDuration(320);
        animator.setInterpolator(new OvershootInterpolator(2.5f));
        animator.start();
    }

    /** Turns a view over; the swap happens while it's edge-on. */
    static void flip(View view, Runnable swap) {
        ObjectAnimator away = ObjectAnimator.ofFloat(view, View.ROTATION_Y, 0, 90).setDuration(120), back = ObjectAnimator.ofFloat(view, View.ROTATION_Y, -90, 0).setDuration(260);
        back.setInterpolator(new OvershootInterpolator(2));
        back.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override public void onAnimationStart(android.animation.Animator a) { swap.run(); }
        });
        AnimatorSet both = new AnimatorSet();
        both.playSequentially(away, back);
        both.start();
    }

    /** Shakes something that needs fixing. */
    static void refuse(View view) {
        float d = 7 * view.getResources().getDisplayMetrics().density;
        ObjectAnimator.ofFloat(view, View.TRANSLATION_X, 0, -d, d, -d * 0.6f, d * 0.6f, 0).setDuration(380).start();
        view.performHapticFeedback(Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS);
    }

    static void tick(View view) { view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); }
}
