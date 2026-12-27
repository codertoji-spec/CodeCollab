package com.codecollab.app;

import android.animation.ValueAnimator;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.view.View;
import android.view.animation.LinearInterpolator;

import java.util.List;

/** The welcome pages' pictures, drawn from the same parts as the real screens. */
final class WelcomeArt extends View {
    enum Kind { EDIT, RUN, SHARE }

    private static final float WIDTH = 312, HEIGHT = 280;
    private static final int ANA = 0xFF6366F1, RAVI = 0xFF10B981, MEI = 0xFFF59E0B;
    private static final String[] CODE = {"function greet(name) {", "  return \"Hi, \" + name;", "}", "", "console.log(greet(\"Ana\"));", "console.log(greet(\"Ravi\"));"};
    private static final String INVITE = "K7P2QX";

    private final Look look;
    private final Kind kind;
    /** Two paints, because a paint forgets its font weight when its typeface changes. */
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG), mono = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Book[] books;
    private ValueAnimator animator;
    /** How far the picture's short story has got, from 0 to 1. */
    private float time = 1;

    WelcomeArt(Look look, Kind kind) {
        super(look.context);
        this.look = look;
        this.kind = kind;
        paint.setTypeface(getResources().getFont(R.font.space_grotesk));
        mono.setTypeface(Typeface.MONOSPACE);
        String[] languages = kind == Kind.RUN ? new String[]{"python", "rust", "java", "cpp", "javascript"} : new String[]{"javascript"};
        books = new Book[languages.length];
        for (int i = 0; i < books.length; i++) books[i] = new Book(look.context, languages[i]);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    /** Plays once. With the phone's animations off, the finished picture shows at once. */
    void play() {
        if (animator != null) animator.cancel();
        if (!ValueAnimator.areAnimatorsEnabled()) return;
        animator = ValueAnimator.ofFloat(0, 1).setDuration(kind == Kind.EDIT ? 2200 : 1300);
        animator.setInterpolator(new LinearInterpolator());
        animator.addUpdateListener(a -> {
            time = (float) a.getAnimatedValue();
            invalidate();
        });
        time = 0;
        animator.start();
    }

    @Override
    protected void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        if (animator != null) animator.cancel();
    }

    /** Progress of one part of the story, easing to a stop. */
    private float part(float start, float end) {
        float x = 1 - Math.max(0, Math.min(1, (time - start) / (end - start)));
        return 1 - x * x * x;
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float scale = Math.min(getWidth() / WIDTH, getHeight() / HEIGHT);
        if (scale <= 0) return;
        canvas.translate((getWidth() - WIDTH * scale) / 2, (getHeight() - HEIGHT * scale) / 2);
        canvas.scale(scale, scale);
        if (kind == Kind.EDIT) edit(canvas);
        else if (kind == Kind.RUN) run(canvas);
        else share(canvas);
    }

    // ── Pictures ─────────────────────────────────────────────────────────────

    private void edit(Canvas canvas) {
        card(canvas, 0, 14, WIDTH, 266);
        roomTitle(canvas, 42);
        avatar(canvas, 262, 42, "A", ANA);
        avatar(canvas, 284, 42, "R", RAVI);
        rule(canvas, 70);
        // Both people type at the same moment, each on their own line.
        typed(canvas, 0, 1, 0);
        typed(canvas, 1, Math.min(1, time / 0.75f), ANA);
        typed(canvas, 2, 1, 0);
        typed(canvas, 3, 1, 0);
        typed(canvas, 4, 1, 0);
        typed(canvas, 5, Math.max(0, Math.min(1, (time - 0.15f) / 0.85f)), RAVI);
    }

    /** One line of code, typed up to a point. A color adds that person's cursor and name. */
    private void typed(Canvas canvas, int line, float part, int person) {
        float x = 40, y = 100 + line * 29;
        mono.setTextSize(12.5f);
        mono.setTextAlign(Paint.Align.RIGHT);
        mono.setColor(look.color(R.color.app_muted));
        canvas.drawText(String.valueOf(line + 1), 26, y, mono);
        mono.setTextAlign(Paint.Align.LEFT);
        String code = CODE[line];
        int shown = Math.round(code.length() * part), at = 0;
        List<Highlighter.Token> tokens = Highlighter.scan(code, "javascript");
        for (Highlighter.Token token : tokens) {
            x = piece(canvas, code, at, Math.min(token.start, shown), R.color.app_ink, x, y);
            x = piece(canvas, code, Math.max(at, token.start), Math.min(token.end, shown), token.color, x, y);
            at = Math.max(at, token.end);
        }
        x = piece(canvas, code, at, shown, R.color.app_ink, x, y);
        if (person == 0) return;
        paint.setColor(person);
        canvas.drawRect(x + 1, y - 13, x + 3, y + 5, paint);
        String name = person == ANA ? "Ana" : "Ravi";
        font(11, Look.SEMIBOLD);
        float wide = paint.measureText(name);
        canvas.drawRoundRect(x + 7, y - 13, x + 19 + wide, y + 5, 6, 6, paint);
        paint.setColor(Look.on(person));
        canvas.drawText(name, x + 13, y - 0.2f, paint);
    }

    private float piece(Canvas canvas, String code, int from, int to, int color, float x, float y) {
        if (to <= from) return x;
        mono.setColor(look.color(color));
        canvas.drawText(code, from, to, x, y, mono);
        return x + mono.measureText(code, from, to);
    }

    private void run(Canvas canvas) {
        float open = part(0, 0.5f);
        // The outer books sit behind the ones nearer the middle.
        for (int i : new int[]{0, 4, 1, 3, 2}) {
            int side = i - 2;
            canvas.save();
            canvas.translate(WIDTH / 2 + side * 55 * open, 78 + Math.abs(side) * Math.abs(side) * 6 * open);
            canvas.rotate(side * 9 * open);
            books[i].draw(canvas, side == 0 ? 1.45f : 1.15f, side < 0 ? -4 : side > 0 ? 6 : 4);
            canvas.restore();
        }
        card(canvas, 0, 162, WIDTH, 278);
        paint.setColor(look.color(R.color.app_ok));
        canvas.drawCircle(22, 188, 4.5f, paint);
        font(15, Look.SEMIBOLD);
        paint.setColor(look.color(R.color.app_ink));
        canvas.drawText("Output", 36, 193, paint);
        mono.setTextSize(14);
        mono.setColor(look.color(R.color.app_ink));
        String[] lines = {"Hi, Ana", "Hi, Ravi"};
        for (int i = 0; i < lines.length; i++) {
            mono.setAlpha(Math.round(255 * part(0.5f + i * 0.2f, 0.7f + i * 0.2f)));
            canvas.drawText(lines[i], 18, 224 + i * 26, mono);
        }
    }

    private void share(Canvas canvas) {
        card(canvas, 0, 14, WIDTH, 266);
        roomTitle(canvas, 42);
        rule(canvas, 70);
        label(canvas, "Can edit", 18, 98);
        // The code's characters land one after another.
        for (int i = 0; i < INVITE.length(); i++) {
            float in = part(i * 0.08f, 0.3f + i * 0.08f), left = 18 + i * 47;
            paint.setColor(look.color(R.color.app_bg));
            canvas.drawRoundRect(left, 110, left + 41, 162, 10, 10, paint);
            mono.setTextSize(26);
            mono.setTextAlign(Paint.Align.CENTER);
            mono.setColor(look.color(R.color.app_accent));
            mono.setAlpha(Math.round(255 * in));
            canvas.drawText(INVITE, i, i + 1, left + 20.5f, 145 - 10 * (1 - in), mono);
        }
        label(canvas, "In this room", 18, 194);
        String[] names = {"Ana", "Ravi", "Mei"};
        int[] colors = {ANA, RAVI, MEI};
        float x = 18;
        for (int i = 0; i < names.length; i++) {
            float in = i == 0 ? 1 : part(0.45f + i * 0.13f, 0.7f + i * 0.13f);
            canvas.save();
            canvas.translate(12 * (1 - in), 0);
            int layer = canvas.saveLayerAlpha(0, 200, WIDTH, 250, Math.round(255 * in));
            avatar(canvas, x + 13, 224, names[i].substring(0, 1), colors[i]);
            font(15, Look.MEDIUM);
            paint.setColor(look.color(R.color.app_ink));
            canvas.drawText(names[i], x + 33, 229, paint);
            x += 33 + paint.measureText(names[i]) + 20;
            canvas.restoreToCount(layer);
            canvas.restore();
        }
    }

    // ── Parts ────────────────────────────────────────────────────────────────

    private void card(Canvas canvas, float left, float top, float right, float bottom) {
        paint.setColor(look.color(R.color.app_field));
        canvas.drawRoundRect(left + 0.5f, top, right - 0.5f, bottom, 20, 20, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1);
        paint.setColor(look.color(R.color.app_line) & 0x00FFFFFF | 0x55000000);
        canvas.drawRoundRect(left + 0.5f, top, right - 0.5f, bottom, 20, 20, paint);
        paint.setStyle(Paint.Style.FILL);
    }

    private void rule(Canvas canvas, float y) {
        paint.setColor(look.color(R.color.app_line) & 0x00FFFFFF | 0x55000000);
        canvas.drawRect(1, y, WIDTH - 1, y + 1, paint);
    }

    private void roomTitle(Canvas canvas, float middle) {
        canvas.save();
        canvas.translate(31, middle);
        books[0].draw(canvas, 0.42f, 4);
        canvas.restore();
        font(17, Look.SEMIBOLD);
        paint.setColor(look.color(R.color.app_ink));
        canvas.drawText("Study group", 54, middle + 6, paint);
    }

    private void label(Canvas canvas, String text, float x, float y) {
        font(13, Look.REGULAR);
        paint.setColor(look.color(R.color.app_muted));
        canvas.drawText(text, x, y, paint);
    }

    private void avatar(Canvas canvas, float x, float y, String letter, int color) {
        paint.setColor(look.color(R.color.app_field));
        canvas.drawCircle(x, y, 15, paint);
        paint.setColor(color);
        canvas.drawCircle(x, y, 13, paint);
        font(14, Look.SEMIBOLD);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setColor(Look.on(color));
        canvas.drawText(letter, x, y + 5, paint);
        paint.setTextAlign(Paint.Align.LEFT);
    }

    private void font(float size, int weight) {
        paint.setFontVariationSettings("'wght' " + weight);
        paint.setTextSize(size);
    }
}
