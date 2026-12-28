package com.codecollab.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.CornerPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PointF;
import android.graphics.drawable.Drawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.animation.PathInterpolator;

import java.util.Arrays;
import java.util.List;
import java.util.function.IntConsumer;

import org.json.JSONObject;

/**
 * Rooms as books on a hanging shelf, in line only. {@link Physics} moves both. Books can be picked up, thrown and tipped over;
 * tilting or shaking the phone moves them too. A tap opens a room.
 * On screen, x runs along the shelf, y towards the viewer and z up.
 */
final class ShelfView extends View implements SensorEventListener {
    static final int MOST = 8;
    private static final float DEEP = 34, BOARD = 6, HEAD = 67, END = 3, END_TALL = 30, SPARE = 52, BACK = 2, FRONT = DEEP - 3;
    private static final float COS = (float) Math.cos(Math.toRadians(14)), SIN = (float) Math.sin(Math.toRadians(14)), TILT = 0.35f, TALL = 0.937f;
    private static final long TIDY = 700, STAGGER = 45;
    private static final PathInterpolator EASE = new PathInterpolator(0.32f, 0.72f, 0, 1);

    private final float dp = getResources().getDisplayMetrics().density;
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint text = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final int ground, ink, dim, bright;
    private final Drawable[] marks;
    private final String[] names, letters;
    private final float[] slim, tall;
    private final Integer[] order;
    private final IntConsumer onOpen;

    Physics physics;
    private long last, lastTick;
    private float owed;
    private boolean running, stirred;

    /** Putting fallen books back: when it began, and where each book was. */
    private long tidying;
    private float[][] mess;

    /** Whether the phone is held tilted, and whether that tilt has had its tick. */
    private boolean leaning, felt;

    private final SensorManager sensors;
    private final Sensor gravity, shake;

    private int held = -1;
    private float downX, downY;
    private PointF finger;
    private boolean dragged;

    ShelfView(Context context, Look look, List<JSONObject> rooms, IntConsumer onOpen) {
        super(context);
        this.onOpen = onOpen;
        ground = look.color(R.color.app_bg);
        ink = look.color(R.color.app_ink);
        dim = look.color(R.color.app_line);
        bright = look.color(R.color.app_accent);
        int n = Math.min(MOST, rooms.size());
        marks = new Drawable[n];
        names = new String[n];
        letters = new String[n];
        slim = new float[n];
        tall = new float[n];
        order = new Integer[n];
        for (int i = 0; i < n; i++) {
            order[i] = i;
            // A room keeps the same size of book wherever it stands.
            int seed = rooms.get(i).optString("id").hashCode() & 0xFFFF;
            slim[i] = 25 + seed % 6;
            tall[i] = 47 + seed / 7 % 12;
            names[i] = rooms.get(i).optString("name");
            int id = getResources().getIdentifier("mark_" + rooms.get(i).optString("language"), "drawable", context.getPackageName());
            if (id != 0) marks[i] = context.getDrawable(id).mutate();
            String name = Languages.get(context).name(rooms.get(i).optString("language"));
            letters[i] = name.length() <= 3 ? name : name.substring(0, 2);
        }
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeJoin(Paint.Join.ROUND);
        line.setStrokeCap(Paint.Cap.ROUND);
        fill.setColor(ground);
        text.setTypeface(getResources().getFont(R.font.space_grotesk));
        text.setFontVariationSettings("'wght' 600");
        sensors = context.getSystemService(SensorManager.class);
        // Android works these out from the gyroscope and the accelerometer together.
        Sensor best = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_GRAVITY);
        gravity = best == null && sensors != null ? sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) : best;
        shake = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
        // Every room here can also be reached in the lists, which screen readers use.
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    @Override
    protected void onMeasure(int width, int height) {
        int wide = getDefaultSize(0, width);
        setMeasuredDimension(wide, Math.round((HEAD + (wide / dp) * SIN / COS * TILT + DEEP * COS * TILT + BOARD + 2) * dp));
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        if (w == oldW && physics != null) return;
        // Books grow a little thicker when there is room for it, but always leave space to move.
        float sum = 0, room = length() - 2 * END;
        for (float t : slim) sum += t + 0.3f;
        float grow = Math.max(0.7f, Math.min(1.4f, (room - SPARE) / sum));
        float[] thick = new float[slim.length];
        for (int i = 0; i < thick.length; i++) thick[i] = slim[i] * grow;
        physics = new Physics(thick, tall, room);
        // They drop onto the shelf one after another.
        if (ValueAnimator.areAnimatorsEnabled()) for (int i = 0; i < thick.length; i++) physics.books[i].z += 5 + 4 * i;
        held = -1;
        tidying = 0;
    }

    private float length() { return (getWidth() / dp - 2 - DEEP * SIN) / COS; }
    private float sx(float x, float y) { return (1 + DEEP * SIN + x * COS - y * SIN) * dp; }
    private float sy(float x, float y, float z) { return (HEAD + (x * SIN + y * COS) * TILT - z * TALL) * dp; }
    private PointF at(float x, float y, float z) { return new PointF(sx(x, y), sy(x, y, z)); }

    // ── Time ─────────────────────────────────────────────────────────────────

    private void wake() {
        if (physics != null) physics.wake();
        invalidate();
    }

    /** Moves the physics on to now. Returns whether anything still moves. */
    private boolean advance() {
        long now = System.nanoTime() / 1000000;
        if (tidying > 0) return putBack(now);
        if (!running) last = now;
        owed += Math.min(50, now - last) / 1000f;
        last = now;
        for (; owed >= Physics.STEP; owed -= Physics.STEP) physics.step();
        if (feels(physics.knock(), now)) Feel.tick(this);
        if (physics.untidy()) tidy();
        if (!physics.asleep()) return true;
        stirred = false;
        return false;
    }

    /** Whether a knock can be felt. A tilt gets one tick, then stays quiet until the phone is held straight again. */
    boolean feels(float knock, long now) {
        if (knock <= 230 || !stirred || now - lastTick <= 70 || leaning && felt) return false;
        lastTick = now;
        felt = leaning;
        return true;
    }

    /** Books that lie around are put back in order once the phone is held straight and nobody touches them. */
    void tidy() {
        if (held >= 0 || tidying > 0 || !physics.level() || !physics.messy()) return;
        tidying = System.nanoTime() / 1000000;
        mess = new float[physics.books.length][];
        for (int i = 0; i < mess.length; i++) {
            Physics.Body b = physics.books[i];
            b.ghost = true;
            mess[i] = new float[]{b.x, b.z, Physics.turned(b)};
        }
        invalidate();
    }

    private boolean putBack(long now) {
        boolean done = true;
        float x = 0.5f;
        for (int i = 0; i < mess.length; i++) {
            Physics.Body b = physics.books[i];
            float part = ValueAnimator.areAnimatorsEnabled() ? Math.max(0, Math.min(1, (now - tidying - i * STAGGER) / (float) TIDY)) : 1, t = EASE.getInterpolation(part);
            float home = x + b.w / 2;
            x += b.w + 0.3f;
            // Straight up and over, so a book doesn't sweep through the others.
            float far = Math.min(1, (Math.abs(home - mess[i][0]) + Math.abs(mess[i][2]) * 30) / 40);
            b.x = mess[i][0] + (home - mess[i][0]) * t;
            b.z = mess[i][1] + (b.h / 2 + 0.2f - mess[i][1]) * t + (float) Math.sin(Math.PI * t) * 26 * far;
            b.angle = mess[i][2] * (1 - t);
            b.vx = b.vz = b.spin = 0;
            if (part < 1) done = false;
        }
        if (done) {
            for (Physics.Body b : physics.books) b.ghost = false;
            tidying = 0;
            running = false;
            physics.wake();
        }
        return true;
    }

    // ── Phone ────────────────────────────────────────────────────────────────

    /** Listens only while the shelf can be seen, to save battery. */
    @Override
    public void onVisibilityAggregated(boolean visible) {
        super.onVisibilityAggregated(visible);
        if (sensors == null) return;
        sensors.unregisterListener(this);
        if (!visible || !ValueAnimator.areAnimatorsEnabled()) return;
        if (gravity != null) sensors.registerListener(this, gravity, SensorManager.SENSOR_DELAY_GAME);
        if (shake != null) sensors.registerListener(this, shake, SensorManager.SENSOR_DELAY_GAME);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        int turned = getDisplay() == null ? Surface.ROTATION_0 : getDisplay().getRotation();
        float x = e.values[0], y = e.values[1];
        float across = turned == Surface.ROTATION_90 ? -y : turned == Surface.ROTATION_180 ? -x : turned == Surface.ROTATION_270 ? y : x;
        float up = turned == Surface.ROTATION_90 ? x : turned == Surface.ROTATION_180 ? -y : turned == Surface.ROTATION_270 ? -x : y;
        if (e.sensor == shake) shaken(across, up);
        else lean(across);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    /** Takes the pull of gravity along the screen's width, in m/s². It is positive when the left side is lower. */
    void lean(float pull) {
        if (physics == null) return;
        float angle = -(float) Math.asin(Math.max(-1, Math.min(1, pull / SensorManager.GRAVITY_EARTH)));
        boolean slept = physics.asleep();
        physics.tilt(angle);
        if (!physics.level()) stirred = leaning = true;
        // Well inside level, so a hand trembling at the edge doesn't tick again.
        else if (physics.straight()) leaning = felt = false;
        if (slept && !physics.asleep()) invalidate();
    }

    /** Takes how the phone is being moved, in m/s². The books stay behind, as they would in a moving box. */
    void shaken(float across, float up) {
        if (physics == null || tidying > 0 || Math.hypot(across, up) < 3) return;
        physics.jolt(-across * 5, -up * 5);
        stirred = true;
        wake();
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    @Override
    protected void onDraw(Canvas canvas) {
        if (physics == null) return;
        running = advance();
        float end = length();
        canvas.save();
        canvas.translate(0, -physics.dip * dp);
        canvas.rotate((float) Math.toDegrees(physics.roll), sx(end / 2, DEEP / 2), sy(end / 2, DEEP / 2, 0));

        box(canvas, 0, end, -BOARD, 0, DEEP);
        box(canvas, 0, END, 0, END_TALL, DEEP);
        sort();
        for (int i : order) book(canvas, i);
        box(canvas, end - END, end, 0, END_TALL, DEEP);
        canvas.restore();

        if (held >= 0) {
            // The free corner under the shelf names the book in hand.
            text.setTextAlign(Paint.Align.LEFT);
            text.setTextSize(14 * getResources().getDisplayMetrics().scaledDensity);
            text.setColor(bright);
            canvas.drawText(TextUtils.ellipsize(names[held], text, getWidth() * 0.55f, TextUtils.TruncateAt.END).toString(), 4 * dp, getHeight() - 3 * dp, text);
        }
        if (running) postInvalidateOnAnimation();
    }

    /** A part of the shelf: its outline and the front's upper edge. */
    private void box(Canvas canvas, float x0, float x1, float z0, float z1, float deep) {
        solid(canvas, hull(new PointF[]{at(x0, 0, z0), at(x1, 0, z0), at(x1, deep, z0), at(x0, deep, z0), at(x0, 0, z1), at(x1, 0, z1), at(x1, deep, z1), at(x0, deep, z1)}), ink, 2);
        Path edge = new Path();
        edge.moveTo(sx(x0 + 1, deep - 1), sy(x0 + 1, deep - 1, z1));
        edge.lineTo(sx(x1 - 1, deep - 1), sy(x1 - 1, deep - 1, z1));
        edge.lineTo(sx(x1 - 1, 1), sy(x1 - 1, 1, z1));
        crease(canvas, edge, dim);
    }

    /** Books further right are nearer, and so are books on top of others. */
    private void sort() {
        for (int k = 1; k < order.length; k++) {
            int i = order[k], j = k;
            for (; j > 0 && covers(order[j - 1], i); j--) order[j] = order[j - 1];
            order[j] = i;
        }
    }

    private boolean covers(int one, int other) {
        Physics.Body a = physics.books[one], b = physics.books[other];
        if (a.z - reach(a) > b.z + reach(b) - 4) return true;
        if (b.z - reach(b) > a.z + reach(a) - 4) return false;
        return a.x > b.x;
    }

    /** Half the height a book takes up at the angle it has. */
    private static float reach(Physics.Body b) { return (float) (Math.abs(Math.cos(b.angle)) * b.h + Math.abs(Math.sin(b.angle)) * b.w) / 2; }

    /** A point on a book, u across the spine and v up it from its center. */
    private PointF on(Physics.Body b, float u, float v, float y) { return at(END + b.atX(u, v), y, b.atZ(u, v)); }

    private void book(Canvas canvas, int i) {
        Physics.Body b = physics.books[i];
        float w = b.w / 2, h = b.h / 2;
        boolean on = held < 0 ? i == 0 : i == held;
        solid(canvas, hull(new PointF[]{on(b, -w, -h, FRONT), on(b, w, -h, FRONT), on(b, w, h, FRONT), on(b, -w, h, FRONT), on(b, -w, -h, BACK), on(b, w, -h, BACK), on(b, w, h, BACK), on(b, -w, h, BACK)}), on ? bright : ink, 3);

        // The front's edges show only towards the sides that can be seen, which changes as the book turns.
        float backX = sx(0, BACK) - sx(0, FRONT), backY = sy(0, BACK, 0) - sy(0, FRONT, 0), u = w - 1.5f, v = h - 1.5f;
        float[][] corners = {{u, -v}, {u, v}, {-u, v}, {-u, -v}};
        PointF center = on(b, 0, 0, FRONT);
        Path inner = new Path();
        boolean joined = false;
        // Starts at the side after a hidden one, so that the visible sides make a single line.
        int first = 0;
        for (int e = 0; e < 4; e++) if (!seen(b, e, center, backX, backY) && seen(b, (e + 1) % 4, center, backX, backY)) first = e + 1;
        for (int k = 0; k < 4; k++) {
            int e = (first + k) % 4;
            if (!seen(b, e, center, backX, backY)) {
                joined = false;
                continue;
            }
            PointF p = on(b, corners[e][0], corners[e][1], FRONT), q = on(b, corners[(e + 1) % 4][0], corners[(e + 1) % 4][1], FRONT);
            if (!joined) inner.moveTo(p.x, p.y);
            inner.lineTo(q.x, q.y);
            joined = true;
        }
        crease(canvas, inner, dim);

        // The raised bands of a bound spine.
        Path bands = new Path();
        for (float z : new float[]{h - 9, 9 - h}) {
            PointF l = on(b, 3 - w, z, FRONT), r = on(b, w - 3, z, FRONT);
            bands.moveTo(l.x, l.y);
            bands.lineTo(r.x, r.y);
        }
        crease(canvas, bands, on ? bright : dim);

        PointF side = on(b, 1, 0, FRONT);
        canvas.save();
        canvas.translate(center.x, center.y);
        canvas.rotate((float) Math.toDegrees(Math.atan2(side.y - center.y, side.x - center.x)));
        if (marks[i] == null) {
            text.setTextAlign(Paint.Align.CENTER);
            text.setTextSize(12 * dp);
            text.setColor(on ? bright : ink);
            canvas.drawText(letters[i], 0, 4 * dp, text);
        } else {
            float wide = marks[i].getIntrinsicWidth(), high = marks[i].getIntrinsicHeight(), shrink = Math.min(17, b.w - 8) * dp / Math.max(wide, high);
            canvas.scale(shrink, shrink);
            marks[i].setTint(on ? bright : ink);
            marks[i].setBounds(Math.round(-wide / 2), Math.round(-high / 2), Math.round(wide / 2), Math.round(high / 2));
            marks[i].draw(canvas);
        }
        canvas.restore();
    }

    /** Whether the right (0), upper (1), left (2) or lower (3) side of a book faces the viewer. */
    private boolean seen(Physics.Body b, int side, PointF center, float backX, float backY) {
        float[][] out = {{b.w / 2, 0}, {0, b.h / 2}, {-b.w / 2, 0}, {0, -b.h / 2}};
        // Two corners of that side, and on which hand of them the back lies compared with the center.
        float[][] ends = {{1, -1, 1, 1}, {1, 1, -1, 1}, {-1, 1, -1, -1}, {-1, -1, 1, -1}};
        float[] s = ends[side];
        PointF p = on(b, s[0] * b.w / 2, s[1] * b.h / 2, FRONT), q = on(b, s[2] * b.w / 2, s[3] * b.h / 2, FRONT), m = on(b, out[side][0], out[side][1], FRONT);
        float dx = q.x - p.x, dy = q.y - p.y;
        return (dx * backY - dy * backX) * (dx * (m.y - center.y) - dy * (m.x - center.x)) > 0;
    }

    private static Path hull(PointF[] points) {
        Arrays.sort(points, (a, b) -> a.x != b.x ? Float.compare(a.x, b.x) : Float.compare(a.y, b.y));
        PointF[] out = new PointF[points.length * 2];
        int n = 0;
        for (int pass = 0, least = 2; pass < 2; pass++, least = n + 1) {
            for (int k = pass; k < points.length; k++) {
                PointF p = points[pass == 0 ? k : points.length - 1 - k];
                while (n >= least && (out[n - 1].x - out[n - 2].x) * (p.y - out[n - 2].y) - (out[n - 1].y - out[n - 2].y) * (p.x - out[n - 2].x) <= 0) n--;
                out[n++] = p;
            }
        }
        // The last point is the first one again. Starting halfway along a side keeps every corner round.
        Path path = new Path();
        path.moveTo((out[0].x + out[1].x) / 2, (out[0].y + out[1].y) / 2);
        for (int k = 1; k < n; k++) path.lineTo(out[k].x, out[k].y);
        path.close();
        return path;
    }

    private void solid(Canvas canvas, Path path, int color, float round) {
        CornerPathEffect corners = new CornerPathEffect(round * dp);
        fill.setPathEffect(corners);
        canvas.drawPath(path, fill);
        line.setPathEffect(corners);
        line.setColor(color);
        line.setStrokeWidth(1.4f * dp);
        canvas.drawPath(path, line);
    }

    private void crease(Canvas canvas, Path path, int color) {
        line.setPathEffect(new CornerPathEffect(2 * dp));
        line.setColor(color);
        line.setStrokeWidth(dp);
        canvas.drawPath(path, line);
    }

    // ── Touch ────────────────────────────────────────────────────────────────

    /** Where on the books' front side a point of the screen is. */
    private PointF world(float px, float py) {
        float end = length(), middleX = sx(end / 2, DEEP / 2), middleY = sy(end / 2, DEEP / 2, 0), c = (float) Math.cos(physics.roll), s = (float) Math.sin(physics.roll);
        float dx = px - middleX, dy = py + physics.dip * dp - middleY;
        float x = middleX + dx * c + dy * s, y = middleY - dx * s + dy * c;
        float along = (x / dp - 1 - DEEP * SIN + FRONT * SIN) / COS;
        return new PointF(along - END, (HEAD + (along * SIN + FRONT * COS) * TILT - y / dp) / TALL);
    }

    /** The middle of a book's front on the screen. */
    PointF middle(int i) { return on(physics.books[i], 0, 0, FRONT); }

    /** The book at a point, or the nearest one within a fingertip of it. */
    private int find(PointF p) {
        int best = -1;
        float least = 10;
        for (int k = order.length - 1; k >= 0; k--) {
            Physics.Body b = physics.books[order[k]];
            float c = (float) Math.cos(b.angle), s = (float) Math.sin(b.angle), dx = p.x - b.x, dz = p.y - b.z;
            float off = Math.max(Math.abs(dx * c + dz * s) - b.w / 2, Math.abs(dz * c - dx * s) - b.h / 2);
            if (off <= 0) return order[k];
            if (off < least) {
                least = off;
                best = order[k];
            }
        }
        return best;
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (physics == null) return false;
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (tidying > 0) return false;
                finger = world(e.getX(), e.getY());
                int i = find(finger);
                // Beside the books, the page scrolls as usual.
                if (i < 0) return false;
                getParent().requestDisallowInterceptTouchEvent(true);
                downX = e.getX();
                downY = e.getY();
                dragged = false;
                held = i;
                stirred = true;
                physics.grab(i, finger.x, finger.y);
                Feel.tick(this);
                wake();
                return true;
            case MotionEvent.ACTION_MOVE:
                if (held < 0) return true;
                if (Math.hypot(e.getX() - downX, e.getY() - downY) > ViewConfiguration.get(getContext()).getScaledTouchSlop()) dragged = true;
                PointF now = world(e.getX(), e.getY());
                if (dragged) physics.drag(now.x - finger.x, now.y - finger.y);
                finger = now;
                wake();
                return true;
            case MotionEvent.ACTION_UP:
                if (!dragged && held >= 0 && e.getEventTime() - e.getDownTime() < ViewConfiguration.getLongPressTimeout()) performClick();
                letGo();
                return true;
            case MotionEvent.ACTION_CANCEL:
                letGo();
                return true;
            default:
                return super.onTouchEvent(e);
        }
    }

    private void letGo() {
        held = -1;
        physics.release();
        wake();
    }

    @Override
    public boolean performClick() {
        super.performClick();
        if (held >= 0) onOpen.accept(held);
        return true;
    }
}
