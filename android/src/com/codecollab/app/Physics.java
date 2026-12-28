package com.codecollab.app;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Upright boxes on a shelf that itself hangs on springs, as rigid bodies in a flat world: x runs along the shelf and z up.
 * Everything is measured in dp and seconds, in the shelf's own frame. Contacts are solved with repeated impulses, the way Box2D does it.
 */
final class Physics {
    static final float STEP = 1 / 120f, GRAVITY = 1700;
    private static final float FRICTION = 0.3f, BOUNCE = 0.22f, SLOP = 0.15f, FASTEST = 1500, WALL = 100, CEILING = 135, MOST_ROLL = 0.07f;
    private static final int ROUNDS = 12;

    static final class Body {
        final float w, h, mass, inertia;
        float x, z, angle, vx, vz, spin;
        /** While it is being put back it ignores everything else. */
        boolean ghost;

        /** The center is at x and z. A mass of 0 never moves. */
        Body(float w, float h, float x, float z, boolean fixed) {
            this.w = w;
            this.h = h;
            this.x = x;
            this.z = z;
            mass = fixed ? 0 : w * h;
            inertia = mass * (w * w + h * h) / 12;
        }

        float perMass() { return mass == 0 ? 0 : 1 / mass; }
        float perInertia() { return mass == 0 ? 0 : 1 / inertia; }

        void push(float px, float pz, float rx, float rz) {
            vx += px * perMass();
            vz += pz * perMass();
            spin += (rx * pz - rz * px) * perInertia();
        }

        /** Where a point of the box is, measured from its center. */
        float atX(float u, float v) { return x + u * (float) Math.cos(angle) - v * (float) Math.sin(angle); }
        float atZ(float u, float v) { return z + u * (float) Math.sin(angle) + v * (float) Math.cos(angle); }
    }

    private static final class Contact {
        Body a, b;
        int id;
        float x, z, nx, nz, gap, normal, slide, massN, massT, target;
    }

    final Body[] books;
    private final Body floor, leftEnd, rightEnd, top;
    private final float length;
    private Map<Integer, Contact> before = new HashMap<>();

    /** The pull along and down the shelf, before the shelf's own roll. */
    private float pullX, pullZ = -GRAVITY;
    /** A jolt from shaking the phone, used up in one step. */
    private float joltX, joltZ;
    /** How the shelf hangs: its roll in radians, positive when the right end is lower, and how far it has dipped. */
    float roll, dip;
    private float rolling, dipping;
    private float load;

    private int held = -1;
    private float heldU, heldV, toX, toZ;
    /** How long nothing has moved, and how long it has been quiet enough to tidy up. A hand always trembles, which only ends the first. */
    private float still, calm;
    /** The hardest knock since it was last read. */
    private float knock;

    Physics(float[] widths, float[] heights, float length) {
        this.length = length;
        books = new Body[widths.length];
        for (int i = 0; i < books.length; i++) books[i] = new Body(widths[i], heights[i], 0, heights[i] / 2, false);
        floor = new Body(length + 2 * WALL, WALL, length / 2, -WALL / 2, true);
        leftEnd = new Body(WALL, 6 * WALL, -WALL / 2, 0, true);
        rightEnd = new Body(WALL, 6 * WALL, length + WALL / 2, 0, true);
        top = new Body(length + 2 * WALL, WALL, length / 2, CEILING + WALL / 2, true);
        for (Body b : books) load += b.mass;
        float x = 0.5f;
        for (Body b : books) {
            b.x = x + b.w / 2;
            x += b.w + 0.3f;
        }
    }

    // ── What moves things ────────────────────────────────────────────────────

    /** Sets the direction of gravity from how far the phone is turned, in radians, positive when its right side is lower. */
    void tilt(float radians) {
        // Turned a little further than the phone, so a small tilt already does something.
        float angle = Math.max(-1.1f, Math.min(1.1f, radians * 1.4f));
        float x = GRAVITY * (float) Math.sin(angle), z = -GRAVITY * (float) Math.cos(angle);
        if (Math.abs(x - pullX) < GRAVITY * 0.008f) return;
        pullX = x;
        pullZ = z;
        still = 0;
    }

    boolean level() { return Math.abs(pullX) < GRAVITY * 0.16f; }

    boolean straight() { return Math.abs(pullX) < GRAVITY * 0.08f; }

    void jolt(float x, float z) {
        joltX += x;
        joltZ += z;
        still = 0;
    }

    /** Holds a book by the point under the finger. */
    void grab(int i, float x, float z) {
        Body b = books[i];
        float c = (float) Math.cos(b.angle), s = (float) Math.sin(b.angle), dx = x - b.x, dz = z - b.z;
        held = i;
        heldU = Math.max(-b.w / 2, Math.min(b.w / 2, dx * c + dz * s));
        heldV = Math.max(-b.h / 2, Math.min(b.h / 2, -dx * s + dz * c));
        toX = b.atX(heldU, heldV);
        toZ = b.atZ(heldU, heldV);
        still = 0;
    }

    void drag(float dx, float dz) {
        toX = Math.max(0, Math.min(length, toX + dx));
        toZ = Math.max(2, Math.min(CEILING - 4, toZ + dz));
        still = 0;
    }

    void release() {
        held = -1;
        still = 0;
    }

    void wake() { still = calm = 0; }
    /** Fallen books keep it awake until they have been put back. */
    boolean asleep() { return still > 0.6f && !(level() && messy()); }
    boolean untidy() { return calm > 1.5f && level() && messy(); }

    float knock() {
        float k = knock;
        knock = 0;
        return k;
    }

    /** True if a book lies down or on top of another, so someone has to put it back. */
    boolean messy() {
        for (Body b : books) if (Math.abs(turned(b)) > 0.5f || b.z > b.h / 2 + 6) return true;
        return false;
    }

    /** The book's lean between half a turn left and half a turn right. */
    static float turned(Body b) { return (float) Math.IEEEremainder(b.angle, 2 * Math.PI); }

    // ── One step ─────────────────────────────────────────────────────────────

    void step() {
        float dt = STEP, side = pullX + GRAVITY * (float) Math.sin(roll);
        // The shelf's own motion is felt by the books as extra weight.
        float middle = length / 2, twist = -(260 * roll + 9 * rolling), lift = -(420 * dip + 16 * dipping);
        for (int i = 0; i < books.length; i++) {
            Body b = books[i];
            if (b.ghost) continue;
            b.vx += side * dt + joltX;
            b.vz += pullZ * dt + joltZ;
            if (i == held) hold(b, dt);
            float speed = (float) Math.hypot(b.vx, b.vz);
            if (speed > FASTEST) {
                b.vx *= FASTEST / speed;
                b.vz *= FASTEST / speed;
            }
            b.spin = Math.max(-14, Math.min(14, b.spin * (1 - 0.6f * dt)));
        }
        joltX = joltZ = 0;

        List<Contact> contacts = new ArrayList<>();
        for (int i = 0; i < books.length; i++) {
            Body b = books[i];
            if (b.ghost) continue;
            float reach = (float) Math.hypot(b.w, b.h) / 2;
            if (b.z < reach) meet(floor, b, 1000 + i, contacts);
            if (b.x < reach) meet(leftEnd, b, 2000 + i, contacts);
            if (b.x > length - reach) meet(rightEnd, b, 3000 + i, contacts);
            if (b.z > CEILING - reach) meet(top, b, 4000 + i, contacts);
            for (int j = i + 1; j < books.length; j++) {
                Body o = books[j];
                if (!o.ghost && Math.hypot(b.x - o.x, b.z - o.z) < reach + Math.hypot(o.w, o.h) / 2) meet(b, o, i * 50 + j, contacts);
            }
        }
        Map<Integer, Contact> now = new HashMap<>();
        for (Contact c : contacts) {
            prepare(c, dt, before.get(c.id));
            now.put(c.id, c);
        }
        for (int round = 0; round < ROUNDS; round++) for (Contact c : contacts) solve(c);
        before = now;

        float weight = 0, turn = 0, energy = 0;
        for (Contact c : contacts) {
            if (c.a != floor) continue;
            weight += c.normal;
            turn += c.normal * (c.x - middle);
        }
        for (Body b : books) {
            if (b.ghost) continue;
            b.x += b.vx * dt;
            b.z += b.vz * dt;
            b.angle += b.spin * dt;
            energy = Math.max(energy, Math.max(Math.hypot(b.vx, b.vz) > 0 ? (float) Math.hypot(b.vx, b.vz) : 0, Math.abs(b.spin) * 40));
        }
        // What the books press on it tips the shelf and makes it dip. It weighs as much as three rows of books.
        float inertia = 3 * Math.max(load, 9000) * length * length / 12;
        rolling += twist * dt + turn / inertia * 1.6f + pullX / GRAVITY * 9 * dt;
        roll += rolling * dt;
        if (Math.abs(roll) > MOST_ROLL) {
            roll = Math.signum(roll) * MOST_ROLL;
            rolling *= -0.2f;
        }
        dipping += lift * dt + (weight - load * GRAVITY * dt) / (3 * Math.max(load, 9000));
        dip = Math.max(-7, Math.min(7, dip + dipping * dt));
        energy = Math.max(energy, Math.max(Math.abs(rolling) * 160, Math.abs(dipping)));
        still = energy < 5 && held < 0 ? still + dt : 0;
        calm = energy < 25 && held < 0 ? calm + dt : 0;
    }

    /** A spring from the finger to the point it holds. */
    private void hold(Body b, float dt) {
        float px = b.atX(heldU, heldV), pz = b.atZ(heldU, heldV), rx = px - b.x, rz = pz - b.z;
        float vx = b.vx - b.spin * rz, vz = b.vz + b.spin * rx;
        float fx = 420 * (toX - px) - 30 * vx, fz = 420 * (toZ - pz) - 30 * vz - pullZ;
        float most = 14000, f = (float) Math.hypot(fx, fz);
        if (f > most) {
            fx *= most / f;
            fz *= most / f;
        }
        b.push(fx * b.mass * dt, fz * b.mass * dt, rx, rz);
        // Fingers also steady it a little.
        b.spin += (-40 * turned(b) - 7 * b.spin) * dt;
    }

    // ── Contacts ─────────────────────────────────────────────────────────────

    private static final int[][] CORNERS = {{1, -1}, {1, 1}, {-1, 1}, {-1, -1}}, SIDES = {{1, 0}, {0, 1}, {-1, 0}, {0, -1}};

    private static float sideX(Body b, int e) { return SIDES[e][0] * (float) Math.cos(b.angle) - SIDES[e][1] * (float) Math.sin(b.angle); }
    private static float sideZ(Body b, int e) { return SIDES[e][0] * (float) Math.sin(b.angle) + SIDES[e][1] * (float) Math.cos(b.angle); }
    private static float cornerX(Body b, int i) { return b.atX(CORNERS[i & 3][0] * b.w / 2, CORNERS[i & 3][1] * b.h / 2); }
    private static float cornerZ(Body b, int i) { return b.atZ(CORNERS[i & 3][0] * b.w / 2, CORNERS[i & 3][1] * b.h / 2); }
    private static float out(Body b, int e) { return (e & 1) == 0 ? b.w / 2 : b.h / 2; }

    /** The side of a that b is furthest outside of, and by how much. */
    private static float[] apart(Body a, Body b) {
        float best = -Float.MAX_VALUE;
        int side = 0;
        for (int e = 0; e < 4; e++) {
            float nx = sideX(a, e), nz = sideZ(a, e), least = Float.MAX_VALUE;
            for (int i = 0; i < 4; i++) least = Math.min(least, nx * (cornerX(b, i) - a.x) + nz * (cornerZ(b, i) - a.z));
            if (least - out(a, e) > best) {
                best = least - out(a, e);
                side = e;
            }
        }
        return new float[]{best, side};
    }

    private static void meet(Body a, Body b, int pair, List<Contact> into) {
        float[] fromA = apart(a, b), fromB = apart(b, a);
        if (fromA[0] > 0 || fromB[0] > 0) return;
        boolean flip = fromB[0] > fromA[0] + 0.1f;
        Body face = flip ? b : a, other = flip ? a : b;
        int e = (int) (flip ? fromB : fromA)[1], facing = 0;
        float nx = sideX(face, e), nz = sideZ(face, e), least = Float.MAX_VALUE;
        for (int i = 0; i < 4; i++) {
            float along = sideX(other, i) * nx + sideZ(other, i) * nz;
            if (along < least) {
                least = along;
                facing = i;
            }
        }
        // The other box's nearest side, cut to the width of this one.
        float tx = -nz, tz = nx, half = out(face, e + 1);
        float x1 = cornerX(other, facing), z1 = cornerZ(other, facing), x2 = cornerX(other, facing + 1), z2 = cornerZ(other, facing + 1);
        float t1 = (x1 - face.x) * tx + (z1 - face.z) * tz, t2 = (x2 - face.x) * tx + (z2 - face.z) * tz;
        for (int k = 0; k < 2; k++) {
            float t = k == 0 ? t1 : t2, cut = Math.max(-half, Math.min(half, t));
            float part = Math.abs(t2 - t1) < 1e-5f ? k : (cut - t1) / (t2 - t1);
            if (part < 0 || part > 1) continue;
            Contact c = new Contact();
            c.x = x1 + (x2 - x1) * part;
            c.z = z1 + (z2 - z1) * part;
            c.gap = (c.x - face.x) * nx + (c.z - face.z) * nz - out(face, e);
            if (c.gap > 0) continue;
            c.a = a;
            c.b = b;
            c.nx = flip ? -nx : nx;
            c.nz = flip ? -nz : nz;
            c.id = pair * 64 + (flip ? 32 : 0) + e * 8 + facing * 2 + k;
            into.add(c);
        }
    }

    private void prepare(Contact c, float dt, Contact old) {
        Body a = c.a, b = c.b;
        float ax = c.x - a.x, az = c.z - a.z, bx = c.x - b.x, bz = c.z - b.z, tx = -c.nz, tz = c.nx, m = a.perMass() + b.perMass();
        float an = ax * c.nz - az * c.nx, bn = bx * c.nz - bz * c.nx, at = ax * tz - az * tx, bt = bx * tz - bz * tx;
        c.massN = 1 / (m + an * an * a.perInertia() + bn * bn * b.perInertia());
        c.massT = 1 / (m + at * at * a.perInertia() + bt * bt * b.perInertia());
        float closing = -speed(c, c.nx, c.nz);
        c.target = Math.min(60, 0.2f / dt * Math.max(0, -c.gap - SLOP));
        if (closing > 70) c.target = Math.max(c.target, closing * BOUNCE);
        if (old == null) {
            knock = Math.max(knock, closing);
            return;
        }
        c.normal = old.normal;
        c.slide = old.slide;
        give(c, c.normal * c.nx + c.slide * tx, c.normal * c.nz + c.slide * tz);
    }

    private static float speed(Contact c, float nx, float nz) {
        Body a = c.a, b = c.b;
        float vx = b.vx - b.spin * (c.z - b.z) - a.vx + a.spin * (c.z - a.z), vz = b.vz + b.spin * (c.x - b.x) - a.vz - a.spin * (c.x - a.x);
        return vx * nx + vz * nz;
    }

    private static void give(Contact c, float px, float pz) {
        c.a.push(-px, -pz, c.x - c.a.x, c.z - c.a.z);
        c.b.push(px, pz, c.x - c.b.x, c.z - c.b.z);
    }

    private static void solve(Contact c) {
        float was = c.normal;
        c.normal = Math.max(0, was + c.massN * (c.target - speed(c, c.nx, c.nz)));
        give(c, (c.normal - was) * c.nx, (c.normal - was) * c.nz);
        float tx = -c.nz, tz = c.nx, most = FRICTION * c.normal, slid = c.slide;
        c.slide = Math.max(-most, Math.min(most, slid - c.massT * speed(c, tx, tz)));
        give(c, (c.slide - slid) * tx, (c.slide - slid) * tz);
    }
}
