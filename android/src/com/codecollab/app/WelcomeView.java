package com.codecollab.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.animation.DecelerateInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Three pages shown once, before the first sign-in. */
final class WelcomeView extends FrameLayout {
    interface Host { void welcomed(AuthView.Mode next); }

    private final Look look;
    private final Pager pager;
    private final Dots dots;
    private final Button next;
    private final TextView skip;
    private final String[] titles = {"Code together, live", "Run it right here", "Share a room with a code"};
    private int page;

    WelcomeView(Context context, int page, Host host) {
        super(context);
        look = new Look(context);
        setBackgroundColor(look.color(R.color.app_bg));

        LinearLayout column = new LinearLayout(context) {
            @Override
            protected void onMeasure(int width, int height) {
                // Keep a comfortable line length on tablets.
                super.onMeasure(MeasureSpec.makeMeasureSpec(Math.min(MeasureSpec.getSize(width), look.dp(448)), MeasureSpec.EXACTLY), height);
            }
        };
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(0, look.dp(12), 0, look.dp(24));
        addView(column, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER_HORIZONTAL));

        LinearLayout top = Ui.row(context);
        top.setPadding(look.dp(24), 0, look.dp(12), 0);
        top.addView(look.heading("CodeCollab", 24), Ui.fill());
        skip = look.link("Skip", () -> host.welcomed(AuthView.Mode.LOGIN));
        skip.setPadding(look.dp(12), 0, look.dp(12), 0);
        top.addView(skip);
        column.addView(top);

        String[] details = {
                "Open a room with friends and see everyone’s edits as they type.",
                "Pick from " + Languages.get(context).listed().size() + " languages, press Run and read the output under your code.",
                "One code lets friends edit with you. Another lets them only watch."};
        WelcomeArt.Kind[] kinds = WelcomeArt.Kind.values();
        pager = new Pager(context);
        for (int i = 0; i < titles.length; i++) pager.addView(page(new WelcomeArt(look, kinds[i]), titles[i], details[i]));
        column.addView(pager, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        column.addView(dots = new Dots(context), Ui.wide(context, 24));
        next = look.button("", true, () -> {
            if (this.page == titles.length - 1) host.welcomed(AuthView.Mode.SIGNUP);
            else turnTo(this.page + 1);
        });
        LinearLayout.LayoutParams wide = Ui.wide(context, 24);
        wide.leftMargin = wide.rightMargin = look.dp(24);
        column.addView(next, wide);

        pager.position = page;
        arrive(page);
    }

    private View page(WelcomeArt art, String title, String detail) {
        LinearLayout box = Ui.column(getContext());
        box.setPadding(look.dp(24), look.dp(16), look.dp(24), 0);
        // The books' shadows reach past the picture's edge.
        box.setClipChildren(false);
        box.setClipToPadding(false);
        // The picture takes whatever room the words leave.
        box.addView(art, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        TextView head = look.heading(title, 32), sub = look.text(detail, 16, Look.REGULAR, R.color.app_muted);
        head.setGravity(Gravity.CENTER);
        sub.setGravity(Gravity.CENTER);
        // Every page keeps room for two lines, so the headings line up.
        sub.setMinLines(2);
        box.addView(head, Ui.wide(getContext(), 24));
        box.addView(sub, Ui.wide(getContext(), 8));
        return box;
    }

    int page() { return page; }

    /** Goes back a page. False on the first one. */
    boolean back() {
        if (page == 0) return false;
        turnTo(page - 1);
        return true;
    }

    private void turnTo(int target) {
        if (target != page) arrive(target);
        pager.settle(target);
    }

    private void arrive(int target) {
        page = target;
        boolean last = page == titles.length - 1;
        next.setText(last ? "Create an account" : "Next");
        skip.setText(last ? "Sign in" : "Skip");
        // Screen readers announce the new page by this title.
        pager.setAccessibilityPaneTitle(titles[page] + ", page " + (page + 1) + " of " + titles.length);
        pager.place();
        ((WelcomeArt) ((ViewGroup) pager.getChildAt(page)).getChildAt(0)).play();
    }

    /** Slides pages sideways, under the finger or by itself. */
    private final class Pager extends FrameLayout {
        float position;
        private final int slop = ViewConfiguration.get(getContext()).getScaledTouchSlop();
        private ValueAnimator slide;
        private VelocityTracker speed;
        private float downX, from;
        private boolean dragging;

        Pager(Context context) { super(context); }

        void place() {
            for (int i = 0; i < getChildCount(); i++) {
                float away = i - position;
                View child = getChildAt(i);
                child.setTranslationX(away * getWidth());
                child.setVisibility(Math.abs(away) < 1 ? VISIBLE : INVISIBLE);
                // Only the page you're on is read out, even while another slides away.
                child.setImportantForAccessibility(i == page ? IMPORTANT_FOR_ACCESSIBILITY_AUTO : IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            }
            dots.invalidate();
        }

        void settle(int target) {
            stop();
            slide = ValueAnimator.ofFloat(position, target).setDuration(320);
            slide.setInterpolator(new DecelerateInterpolator(2));
            slide.addUpdateListener(a -> {
                position = (float) a.getAnimatedValue();
                place();
            });
            slide.start();
        }

        private void stop() {
            if (slide != null) slide.cancel();
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldW, int oldH) {
            super.onSizeChanged(w, h, oldW, oldH);
            place();
        }

        @Override
        protected void onDetachedFromWindow() {
            super.onDetachedFromWindow();
            stop();
        }

        @Override
        public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    stop();
                    speed = VelocityTracker.obtain();
                    speed.addMovement(e);
                    downX = e.getX();
                    from = position;
                    dragging = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    if (speed == null) return false;
                    speed.addMovement(e);
                    float moved = e.getX() - downX;
                    if (!dragging) {
                        if (Math.abs(moved) < slop) return true;
                        // Starts from here, so the page doesn't jump.
                        dragging = true;
                        downX = e.getX();
                        moved = 0;
                    }
                    float want = from - moved / getWidth(), end = titles.length - 1;
                    position = want < 0 ? want / 4 : want > end ? end + (want - end) / 4 : want;
                    place();
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if (speed == null) return false;
                    speed.addMovement(e);
                    speed.computeCurrentVelocity(1000);
                    float flick = speed.getXVelocity() / look.dp(1);
                    speed.recycle();
                    speed = null;
                    int target = Math.round(position);
                    if (dragging && e.getActionMasked() == MotionEvent.ACTION_UP && Math.abs(flick) > 300) {
                        target = (int) (flick < 0 ? Math.ceil(position) : Math.floor(position));
                    }
                    turnTo(Math.max(0, Math.min(titles.length - 1, target)));
                    return true;
                default:
                    return true;
            }
        }
    }

    /** Shows which page this is. The mark stretches as it moves. */
    private final class Dots extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        Dots(Context context) {
            super(context);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        }

        @Override
        protected void onMeasure(int width, int height) { setMeasuredDimension(getDefaultSize(0, width), look.dp(8)); }

        @Override
        protected void onDraw(Canvas canvas) {
            float dot = getHeight(), gap = dot, extra = dot * 2, x = (getWidth() - titles.length * dot - (titles.length - 1) * gap - extra) / 2;
            for (int i = 0; i < titles.length; i++) {
                float near = Math.max(0, 1 - Math.abs(i - Math.max(0, Math.min(titles.length - 1, pager.position)))), w = dot + extra * near;
                paint.setColor(look.color(R.color.app_line));
                canvas.drawRoundRect(x, 0, x + w, dot, dot / 2, dot / 2, paint);
                paint.setColor(look.color(R.color.app_accent));
                paint.setAlpha(Math.round(255 * near));
                canvas.drawRoundRect(x, 0, x + w, dot, dot / 2, dot / 2, paint);
                x += w + gap;
            }
        }
    }
}
