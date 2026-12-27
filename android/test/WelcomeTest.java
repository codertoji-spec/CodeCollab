package com.codecollab.app;

import android.content.*; import android.content.res.*; import android.net.Uri; import android.view.*; import android.widget.*;

/** Runs the first-time pages the way ScreenTest runs the dashboard. */
public class WelcomeTest extends ScreenTest {
    static boolean closed;
    static class Auth extends AuthActivity { Resources r; public Resources getResources() { return r; } public void startActivity(Intent i) { started = i; } public void finish() { closed = true; } }

    public static void main(String[] a) {
        apk = a[0]; out = a[1]; server = false;
        try { setUp(); check(); } catch (Throwable t) { t.printStackTrace(System.out); fails++; }
        System.out.println(fails + " failed (welcome)"); System.exit(fails);
    }

    static View pager(Auth h) { View v = find(h, "Code together"); if (v == null) v = find(h, "Run it right"); if (v == null) v = find(h, "Share a room"); return (View) v.getParent().getParent(); }
    static String title(Auth h) { String s = ""; for (String t : new String[]{"Code together, live", "Run it right here", "Share a room with a code"}) if (find(h, t) != null) s += t; return s; }

    static void check() throws Exception {
        Auth h = open(new Auth(), true, 1); draw(h, "welcome-start", 2230); pump(900); draw(h, "welcome-typing"); pump(1700); draw(h, "welcome-1");
        ok(title(h).equals("Code together, live") && find(h, "Next") != null && find(h, "Skip") != null, "first start shows the first page only");
        tap(h, "Next"); pump(150); draw(h, "welcome-slide"); pump(1700); draw(h, "welcome-2"); ok(title(h).equals("Run it right here"), "Next turns the page");
        swipe(pager(h), 900, 200); pump(1800); draw(h, "welcome-3"); ok(title(h).equals("Share a room with a code") && find(h, "Create an account") != null && find(h, "Sign in") != null, "sliding left reaches the last page");
        swipe(pager(h), 900, 200); pump(600); ok(title(h).equals("Share a room with a code"), "the last page stays put");
        swipe(pager(h), 200, 900); pump(600); ok(title(h).equals("Run it right here"), "sliding right goes back");
        View p = pager(h); touch(p, 0, 500, 500); touch(p, 1, 500, 500); pump(500); ok(title(h).equals("Run it right here"), "a tap on the page does nothing");
        h.onBackPressed(); pump(500); ok(title(h).equals("Code together, live") && !closed, "Back goes back a page");
        tap(h, "Next"); tap(h, "Next"); pump(600); ok(title(h).equals("Share a room with a code"), "quick taps keep up");
        Configuration c = new Configuration(h.getResources().getConfiguration()); c.uiMode = 1 | 16; h.r.updateConfiguration(c, h.r.getDisplayMetrics()); h.onConfigurationChanged(c); draw(h, "welcome-light-3"); pump(1800); draw(h, "welcome-light-3"); ok(title(h).equals("Share a room with a code"), "switching to light keeps the page");
        ok(!store.containsKey("welcomed"), "not marked as seen yet"); tap(h, "Create an account"); ok(find(h, "Write and run code") != null && Boolean.TRUE.equals(store.get("welcomed")), "Create an account opens sign-up");
        h = open(new Auth(), true, 1); ok(title(h).isEmpty() && find(h, "Forgot password?") != null, "the next start goes to sign-in");
        store.clear(); h = open(new Auth(), false, 1); pump(2600); draw(h, "welcome-light-1"); tap(h, "Next"); pump(1800); draw(h, "welcome-light-2"); tap(h, "Skip"); ok(find(h, "Forgot password?") != null, "Skip opens sign-in");
        store.clear(); h = open(new Auth(), true, 1); h.onNewIntent(new Intent(Intent.ACTION_VIEW, Uri.parse("https://code-collab-woad.vercel.app/reset-password?token=x"))); draw(h, "welcome-reset"); ok(title(h).isEmpty() && find(h, "Set a new password") != null, "a reset link opens over the welcome pages");
        store.clear(); store.put("token", "t"); started = null; h = open(new Auth(), true, 1); ok(started != null && Boolean.TRUE.equals(store.get("welcomed")), "signed-in people go straight home and never see it");
        store.clear(); closed = false; h = open(new Auth(), true, 1); draw(h, "welcome-start"); WelcomeView w = null; for (View v : all(h.getWindow().getDecorView())) if (v instanceof WelcomeView) w = (WelcomeView) v; ok(!w.back() && w.page() == 0, "Back on the first page is left to the system");
        h = open(new Auth(), true, 1.8f); pump(2600); draw(h, "welcome-bigtext", 1680); View next = find(h, "Next"); ok(topOf(next) + next.getHeight() <= 1680, "the button fits with large text on a short phone");
    }
}
