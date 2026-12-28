package com.codecollab.app;

import android.app.*; import android.content.*; import android.content.pm.*; import android.content.res.*; import android.graphics.*; import android.os.*; import android.util.*; import android.view.*; import android.widget.*;
import java.io.*; import java.lang.reflect.*; import java.net.InetAddress; import java.net.ServerSocket; import java.net.Socket; import java.util.*;

/** Runs the room screens on this phone's own Android runtime against a pretend server, and saves pictures. See run.sh. */
public class ScreenTest {
    static Context sys; static Object at; static String apk, out; static int fails;
    static Map<String, Object> store = new HashMap<>(); static List<String> hits = Collections.synchronizedList(new ArrayList<>());
    static volatile String rooms = "[]"; static volatile boolean down; static Intent started; static boolean server = true;

    public static void main(String[] a) {
        apk = a[0]; out = a[1];
        try { setUp(); test(); } catch (Throwable t) { for (Throwable x = t; x != null; x = x.getCause()) { System.out.println(x); for (int i = 0; i < Math.min(14, x.getStackTrace().length); i++) System.out.println("  " + x.getStackTrace()[i]); } fails++; }
        System.out.println(fails + " failed"); System.exit(fails);
    }

    static void test() throws Exception {
        String[][] r = {{"Weather station", "python"}, {"Physics simulation", "cpp"}, {"College project backend with a really long room name", "java"}, {"Landing page", "typescript"}, {"Query drills", "sql"}, {"Rust notes", "rust"}, {"Go server", "go"}};
        StringBuilder b = new StringBuilder("[");
        for (int i = 0; i < r.length; i++) b.append(i > 0 ? "," : "").append("{\"id\":\"r" + i + "\",\"name\":\"" + r[i][0] + "\",\"language\":\"" + r[i][1] + "\",\"created_at\":\"" + java.time.Instant.now().minusSeconds(3600L * (1 + i * i * 30)) + "\"}");
        String full = b + "]"; rooms = full; store.put("token", "t");

        RoomList h = open(new Home(), true, 1); shows(h, "Physics simulation"); ok(cards(h).equals("[Weather station, Physics simulation, College project backend with a really long room name]"), "three newest rooms " + cards(h)); draw(h, "home-new");
        tap(h, "See all"); ok(started.getComponent().getClassName().endsWith("AllRoomsActivity"), "See all opens the page");
        RoomList l = open(new All(), true, 1); shows(l, "All rooms"); int n = 0; for (String[] x : r) if (find(l, x[0]) != null) n++; ok(n == r.length, "all " + n + " rooms listed");
        tap(l, "Rust notes"); ok("r5".equals(started.getStringExtra("id")), "a room opens from the list");
        tap(h, "Physics simulation"); ok("r1".equals(started.getStringExtra("id")), "a room opens from the dashboard");
        h = open(new Home(), false, 1); pump(900); ok(cards(h).equals("[Physics simulation, Rust notes, Weather station]"), "last opened first, then newest " + cards(h)); draw(h, "home-light");
        rooms = full.replace("Rust notes", "Rust notes 2"); h = open(new Home(), true, 1); pump(900); ok(find(h, "Rust notes 2") != null, "renamed room shows its new name");
        rooms = full.replaceFirst("\\{\"id\":\"r5\"[^}]*\\},", ""); h = open(new Home(), true, 1); pump(900); ok(find(h, "Rust notes") == null, "deleted room leaves the dashboard"); rooms = full;

        started = null; int before = hits.size(); tap(h, "Create room"); tap(h, "Join"); ok(find(h, "Give your room a name.") != null && find(h, "Enter the code from") != null && !hits.subList(before, hits.size()).toString().contains("POST"), "empty boxes are explained, nothing sent"); draw(h, "home-errors");
        reel(h).show("rust"); pump(1300); ok("rust".equals(store.get("language")), "a book picks the language"); field(h, 0).setText("Demo"); tap(h, "Create room"); pump(900); ok(hits.toString().contains("\"language\":\"rust\"") && hits.toString().contains("Demo") && started != null && "new1".equals(started.getStringExtra("id")), "a new room is created and opened"); ok(field(h, 0).length() == 0 && find(h, "One moment") == null, "the form is ready again");
        field(h, 1).setText("bad"); tap(h, "Join"); pump(900); ok(find(h, "Room not found") != null, "a wrong code is explained"); field(h, 1).setText("good1"); field(h, 1).onEditorAction(6); pump(900); ok("j1".equals(started.getStringExtra("id")), "joining from the keyboard opens the room");
        h = open(new Home(), true, 1); shows(h, "Shared by a friend"); draw(h, "home-dark");
        { View name = find(h, "CodeCollab"), mine = find(h, "Your rooms"), sv = null; for (View v : all(h.getWindow().getDecorView())) if (v instanceof ScrollView) sv = v;
          int[] p = new int[2], q = new int[2]; p[1] = topOf(name); q[1] = topOf(mine); int top0 = p[1], was = q[1];
          sv.scrollTo(0, 400); p[1] = topOf(name); q[1] = topOf(mine); ok(sv.getScrollY() > 100 && p[1] == top0 && q[1] == was - sv.getScrollY(), "the top bar stays while the rooms scroll"); draw(h, "home-scrolled"); sv.scrollTo(0, 0); } l = open(new All(), false, 1); shows(l, "Joined with a code"); draw(l, "all-light");
        Method m = RoomList.class.getDeclaredMethod("remember", org.json.JSONObject.class, boolean.class); m.setAccessible(true); m.invoke(l, new org.json.JSONObject("{\"id\":\"j1\"}"), false); m = RoomList.class.getDeclaredMethod("refresh"); m.setAccessible(true); m.invoke(l); ok(find(l, "Shared by a friend") == null, "a joined room can be removed");
        draw(open(new Home(), true, 1.5f), "home-bigtext");
        down = true; h = open(new Home(), true, 1); shows(h, "Try again"); ok(find(h, "from last time") != null && find(h, "Physics simulation") != null, "server problem keeps the saved rooms"); down = false; tap(h, "Try again"); pump(900); ok(find(h, "Try again") == null, "try again recovers");
        rooms = full.substring(0, full.indexOf("},") + 1) + "]"; store.remove("recent"); h = open(new Home(), true, 1); pump(900); ok(cards(h).equals("[Weather station]") && find(h, "See all") != null, "one room"); draw(h, "home-one");
        rooms = "[]"; h = open(new Home(), false, 1); shows(h, "No rooms yet"); ok(find(h, "See all") == null, "no See all without rooms"); draw(h, "home-empty");
        store.put("language", "sql"); h = open(new Home(), true, 1); pump(500); ok(reel(h).language().equals("sql"), "the last language is still picked next time"); store.put("language", "javascript");
        ok(HomeActivity.codeIn(" AB12CD \n").equals("AB12CD") && HomeActivity.codeIn("Join my CodeCollab room “x” with code ZX81QQ\nhttps://a.b/dashboard").equals("ZX81QQ") && HomeActivity.codeIn("some other copied sentence").isEmpty(), "paste finds the code");
        rooms = full; for (boolean dark : new boolean[]{true, false}) { h = open(new Home(), dark, 1); pump(900); draw(h, "shelf-rest" + dark); ShelfView v = null; for (View x : all(h.getWindow().getDecorView())) if (x instanceof ShelfView) v = (ShelfView) x;
            Physics p = v.physics; run(p, 3); draw(h, "phys-still" + dark); PointF mid = v.middle(3); started = null; float home = p.books[3].z; touch(v, 0, mid.x, mid.y); for (int k = 1; k <= 30; k++) { touch(v, 2, mid.x + 3 * k, mid.y - 3 * k); run(p, 0.016f); } run(p, 0.4f); ok(p.books[3].z > home + 15, "a book can be lifted"); draw(h, "phys-lift" + dark);
            touch(v, 1, mid.x + 90, mid.y - 90); ok(started == null, "dragging doesn't open the room"); run(p, 0.25f); draw(h, "phys-fall" + dark); run(p, 4); ok(p.asleep(), "the books come to rest"); draw(h, "phys-rest" + dark);
            if (p.messy()) { v.tidy(); for (int k = 0; k < 14; k++) { pump(100); draw(h, "x"); if (k == 3) draw(h, "phys-tidy" + dark); } run(p, 3); } ok(!p.messy(), "fallen books are put back");
            v.lean(0); v.lean(3); long t = 1L << 50; ok(v.feels(500, t) && !v.feels(500, t + 100) && !v.feels(500, t + 5000), "a held tilt ticks only once"); v.lean(1.7f); v.lean(3); ok(!v.feels(500, t + 6000), "trembling at the edge of level doesn't tick again"); v.lean(0); v.lean(-3); ok(v.feels(500, t + 7000), "a new tilt ticks again"); v.lean(0); ok(v.feels(500, t + 8000) && v.feels(500, t + 9000), "knocks are still felt with the phone straight");
            java.lang.reflect.Field tick = ShelfView.class.getDeclaredField("lastTick"); tick.setAccessible(true); tick.setLong(v, 0);
            float before3 = p.books[0].x; v.lean(-6); run(p, 1.2f); draw(h, "phys-right" + dark); ok(p.books[0].x > before3 + 15, "tilting right slides the books"); v.lean(6); run(p, 2); draw(h, "phys-left" + dark); v.lean(0); v.shaken(-25, -30); v.shaken(-25, -30); v.shaken(-25, -30); run(p, 0.12f); ok(p.books[2].z > p.books[2].h / 2 + 2, "shaking makes them jump"); draw(h, "phys-shake" + dark); run(p, 4); v.tidy(); for (int k = 0; k < 14; k++) { pump(100); draw(h, "x"); } run(p, 3);
            Physics.Body fell = p.books[6]; fell.angle = -1.57f; fell.x += 30; fell.z = fell.w / 2 + 1; boolean tidied = false; for (int k = 0; k < 400 && !tidied; k++) { v.lean(k % 2 == 0 ? 0.12f : -0.12f); run(p, 0.016f); tidied = p.untidy(); } ok(tidied, "a fallen book is noticed in a trembling hand"); v.tidy(); draw(h, "phys-fallen" + dark); for (int k = 0; k < 14; k++) { pump(100); draw(h, "x"); if (k == 3) draw(h, "phys-tidy" + dark); } run(p, 3); ok(!p.messy() && p.asleep(), "and put back");
            touch(v, 0, 1060, 20); ok(!v.onTouchEvent(MotionEvent.obtain(0, 0, 0, 1000, 10, 0)), "beside the books the page scrolls"); mid = v.middle(1); touch(v, 0, mid.x, mid.y); touch(v, 1, mid.x, mid.y); ok(started != null && cards(h).split(", ").length == 3, "a tap opens the book's room"); }
        store.remove("peeked"); store.remove("recent"); rooms = full; h = open(new Home(), true, 1); pump(900); draw(h, "feel-rest"); List<SwipeRow> w = new ArrayList<>(); for (View x : all(h.getWindow().getDecorView())) if (x instanceof SwipeRow) w.add((SwipeRow) x);
        ok(w.size() == 3, "rows can slide"); pump(900); ok(w.get(0).isOpen() && Boolean.TRUE.equals(store.get("peeked")), "the first row peeks once"); pump(1500); ok(!w.get(0).isOpen(), "and goes back");
        started = null; swipe(w.get(0), 900, 500); pump(500); ok(w.get(0).isOpen() && started == null, "sliding left shows the buttons without opening the room"); draw(h, "feel-swipe");
        swipe(w.get(1), 900, 500); pump(500); ok(w.get(1).isOpen() && !w.get(0).isOpen(), "only one row stays open"); swipe(w.get(1), 300, 300); pump(500); ok(!w.get(1).isOpen() && started == null, "tapping an open row only closes it");
        swipe(w.get(2), 300, 600); pump(400); ok(!w.get(2).isOpen() && started == null, "sliding right does nothing");
        Button join = (Button) find(h, "Join"); int plain = join.getCurrentTextColor(); field(h, 1).setText("AB12CD"); ok(join.getCurrentTextColor() != plain, "Join lights up when the code is complete"); Carousel c = reel(h); pump(1100); draw(h, "reel-rest"); java.lang.reflect.Field pf = HomeActivity.class.getDeclaredField("picked"), cf = HomeActivity.class.getDeclaredField("covered"); pf.setAccessible(true); cf.setAccessible(true); ok(c.language().equals(pf.get(h)) && c.language().equals(cf.get(h)), "the book in the name box matches the middle one"); String was = c.language(); int size = Languages.get(h).listed().size(), first = Languages.get(h).listed().indexOf(was);
        swipe(c, 700, 640 - 360); pump(60); draw(h, "reel-move"); pump(1300); String after = c.language(); ok(!after.equals(was) && after.equals(store.get("language")), "sliding picks another language: " + after);
        String at = c.language(); touch(c, 0, 1000, 200); touch(c, 1, 1000, 200); pump(900); int step = Math.floorMod(Languages.get(h).listed().indexOf(c.language()) - Languages.get(h).listed().indexOf(at), size); ok(step == 1, "tapping the right book turns to it");
        c.show("javascript"); pump(1300); touch(c, 0, 80, 200); touch(c, 1, 80, 200); pump(900); ok(c.language().equals(Languages.get(h).listed().get(size - 1)), "the row goes round without an end: " + c.language()); draw(h, "reel-round");
        at = c.language(); touch(c, 0, 540, 200); touch(c, 1, 540, 200); pump(700); ok(c.language().equals(at), "tapping the middle book keeps it");
        View shake = field(h, 0); tap(h, "Create room"); View box = shake; while (!(box instanceof Field)) box = (View) box.getParent(); boolean shook = false; for (int k = 0; k < 8; k++) { pump(40); shook |= box.getTranslationX() != 0; } pump(300); ok(shook && box.getTranslationX() == 0, "an empty name shakes and settles");
        View row = (View) find(h, "Physics simulation").getParent().getParent(); View book = ((ViewGroup) row).getChildAt(0); row.setPressed(true); pump(300); ok(book.getRotation() < -5, "a held row tips its book " + book.getRotation()); draw(h, "feel-press"); row.setPressed(false); pump(500); ok(Math.abs(book.getRotation()) < 0.1f, "and lets it go");
        for (boolean dark : new boolean[]{true, false}) { h = open(new Home(), dark, 1); pump(300); List<String> every = Languages.get(h).listed(); ListView list = new ListView(h); list.setDivider(null); list.setBackgroundColor(h.look.color(R.color.app_field)); list.setAdapter(new LanguageList(h.look, every, "python")); h.setContentView(list); draw(h, "languages" + dark); draw(h, "languages" + dark);
            View line = list.getChildAt(1); ok(every.get(1).equals("python") && ((ViewGroup) line).getChildAt(0) instanceof BookView && ((TextView) ((ViewGroup) line).getChildAt(1)).getText().toString().equals("Python 3") && ((ViewGroup) line).getChildCount() == 3, "the language list shows a book beside each name and marks the current one"); ok(((ViewGroup) list.getChildAt(0)).getChildCount() == 2, "other languages aren't marked");
            list.setSelection(every.size() - 1); draw(h, "languages-end" + dark); ok(list.getLastVisiblePosition() == every.size() - 1 && ((TextView) ((ViewGroup) list.getChildAt(list.getChildCount() - 1)).getChildAt(1)).getText().toString().equals(Languages.get(h).name(every.get(every.size() - 1))), "the list scrolls to its last language"); }
        for (boolean dark : new boolean[]{true, false}) { store.remove("theme"); h = open(new Home(), dark, 1); pump(900); themeKey(h, dark ? "Switch to light" : "Switch to dark").performClick(); ok((dark ? "light" : "dark").equals(store.get("theme")), "the button leaves the phone's " + (dark ? "dark" : "light") + " theme");
            h = open(new Home(), dark, 1); pump(900); ok((h.look.color(R.color.app_bg) == 0xFFFFF5DA) == dark, dark ? "cream on a dark phone" : "dark on a light phone"); if (dark) draw(h, "home-cream"); themeKey(h, dark ? "Switch to dark" : "Switch to light").performClick(); h = open(new Home(), dark, 1); ok((h.look.color(R.color.app_bg) == 0xFFFFF5DA) != dark, "and a second tap switches back"); }
        store.put("theme", "light"); h.signOut(null); ok("light".equals(store.get("theme")), "sign out keeps the theme choice");
        h.signOut(null); ok(!store.containsKey("recent") && !store.containsKey("rooms") && !store.containsKey("token"), "sign out clears saved rooms");
    }

    static class Home extends HomeActivity { Resources r; public Resources getResources() { return r; } public void startActivity(Intent i) { started = i; } public void finish() {} public void recreate() {} }
    static class All extends AllRoomsActivity { Resources r; public Resources getResources() { return r; } public void startActivity(Intent i) { started = i; } public void finish() {} }

    static View themeKey(Activity h, String label) { for (View v : all(h.getWindow().getDecorView())) if (v.getContentDescription() != null && v.getContentDescription().toString().startsWith(label)) return v; throw new AssertionError("no button: " + label); }

    /** Names on the dashboard's cards, each written under its book. */
    static String cards(Activity h) { List<String> l = new ArrayList<>(); for (View v : all(h.getWindow().getDecorView())) if (v instanceof LinearLayout && v.isLongClickable()) l.add(((TextView) ((ViewGroup) ((ViewGroup) v).getChildAt(1)).getChildAt(0)).getText().toString()); return l.toString(); }
    static EditText field(Activity h, int n) { for (View v : all(h.getWindow().getDecorView())) if (v instanceof EditText && n-- == 0) return (EditText) v; return null; }

    // ── Helpers ──────────────────────────────────────────────────────────────

    static List<View> all(View v) { List<View> l = new ArrayList<>(); if (v.getVisibility() != 0) return l; l.add(v); if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) l.addAll(all(((ViewGroup) v).getChildAt(i))); return l; }
    /** Where a view is on screen. The system only knows this for views in a real window. */
    static int topOf(View v) { int y = 0; for (; ; v = (View) v.getParent()) { y += v.getTop(); if (!(v.getParent() instanceof View)) return y; y -= ((View) v.getParent()).getScrollY(); } }
    static View find(Activity h, String s) { for (View v : all(h.getWindow().getDecorView())) if (v instanceof TextView && ((TextView) v).getText().toString().equals(s)) return v; for (View v : all(h.getWindow().getDecorView())) if (v instanceof TextView && ((TextView) v).getText().toString().contains(s)) return v; return null; }
    static void tap(Activity h, String s) { View v = find(h, s); while (v != null && !v.hasOnClickListeners()) v = v.getParent() instanceof View ? (View) v.getParent() : null; if (v == null) ok(false, "tap " + s); else v.performClick(); }
    static void shows(Activity h, String s) { for (int i = 0; i < 20 && find(h, s) == null; i++) pump(150); pump(300); ok(find(h, s) != null, "shows “" + s + "”"); }
    static void ok(boolean good, String s) { System.out.println((good ? "ok   " : "FAIL ") + s); if (!good) fails++; }
    static class Stop extends RuntimeException {}
    /** Drags like a finger, through the row's own handling. */
    static void swipe(View v, float a, float b) { long t = SystemClock.uptimeMillis(); for (int k = 0; k <= 11; k++) { MotionEvent e = MotionEvent.obtain(t, t + k * 16, k == 0 ? 0 : k == 11 ? 1 : 2, a + (b - a) * Math.min(k, 10) / 10, v.getHeight() / 2f, 0); v.dispatchTouchEvent(e); e.recycle(); } }
    static Carousel reel(Activity h) { for (View v : all(h.getWindow().getDecorView())) if (v instanceof Carousel) return (Carousel) v; return null; }
    static void run(Physics p, float seconds) { for (float t = 0; t < seconds; t += Physics.STEP) p.step(); }
    static void touch(View v, int action, float x, float y) { MotionEvent e = MotionEvent.obtain(0, 0, action, x, y, 0); v.onTouchEvent(e); e.recycle(); }
    static void pump(long ms) { new Handler(Looper.getMainLooper()).postDelayed(() -> { throw new Stop(); }, ms); try { Looper.loop(); } catch (Stop s) {} }
    static void draw(Activity h, String n) throws Exception { draw(h, n, 2230); }
    static void draw(Activity h, String n, int tall) throws Exception { View r = h.getWindow().getDecorView(); r.measure(View.MeasureSpec.makeMeasureSpec(1080, 1 << 30), View.MeasureSpec.makeMeasureSpec(tall, 1 << 30)); r.layout(0, 0, 1080, tall); for (View q : all(r)) if (q instanceof EditText) ((EditText) q).onPreDraw(); Bitmap b = Bitmap.createBitmap(1080, 2230, Bitmap.Config.ARGB_8888); r.draw(new Canvas(b)); try (FileOutputStream o = new FileOutputStream(out + "/" + n + ".png")) { b.compress(Bitmap.CompressFormat.PNG, 100, o); } }

    static <T extends Screen> T open(T h, boolean night, float scale) throws Exception {
        AssetManager am = AssetManager.class.getDeclaredConstructor().newInstance(); am.getClass().getMethod("addAssetPath", String.class).invoke(am, apk);
        DisplayMetrics dm = new DisplayMetrics(); dm.density = 2.625f; dm.densityDpi = 420; dm.scaledDensity = 2.625f * scale; dm.widthPixels = 1080; dm.heightPixels = 2400;
        Configuration c = new Configuration(sys.getResources().getConfiguration()); c.densityDpi = 420; c.fontScale = scale; c.uiMode = 1 | (night ? 32 : 16); if (store.containsKey("theme")) c.uiMode = 1 | (store.get("theme").equals("dark") ? 32 : 16); Resources res = new Resources(am, dm, c);
        f(h.getClass(), "r").set(h, res);
        SharedPreferences sp = prefs();
        Context base = new ContextThemeWrapper(sys, 0) { public Resources getResources() { return res; } public AssetManager getAssets() { return am; } public String getPackageName() { return "com.codecollab.app"; } public ApplicationInfo getApplicationInfo() { return info(); } public SharedPreferences getSharedPreferences(String n, int m) { return sp; } };
        ActivityInfo ai = new ActivityInfo(); ai.applicationInfo = info(); ai.packageName = "com.codecollab.app"; ai.name = h.getClass().getSuperclass().getName(); ai.theme = R.style.BookTheme;
        Method attach = null; for (Method m : Activity.class.getDeclaredMethods()) if (m.getName().equals("attach")) attach = m; attach.setAccessible(true);
        Class<?>[] t = attach.getParameterTypes(); Object[] v = new Object[t.length];
        for (int i = 0; i < t.length; i++) { String n = t[i].getName(); v[i] = n.equals("android.content.Context") ? base : n.endsWith("ActivityThread") ? at : n.endsWith(".Instrumentation") ? new Instrumentation() : n.endsWith(".Application") ? f(at.getClass(), "mInitialApplication").get(at) : n.endsWith(".Intent") ? new Intent().setComponent(new ComponentName("com.codecollab.app", ai.name)) : n.endsWith(".ActivityInfo") ? ai : n.endsWith("CharSequence") ? "" : n.endsWith(".Configuration") ? c : t[i] == int.class ? (Object) 0 : t[i] == boolean.class ? (Object) false : n.endsWith(".IBinder") ? new Binder() : null; }
        attach.invoke(h, v); h.setTheme(R.style.BookTheme);
        if (h instanceof RoomActivity) { h.setIntent(new Intent().putExtra("id", "r1").putExtra("name", "Physics simulation")); ((RoomActivity) h).onCreate(null); return h; }
        if (h instanceof AuthActivity) { ((AuthActivity) h).onCreate(null); return h; }
        if (h instanceof HomeActivity) ((HomeActivity) h).onCreate(null); else ((AllRoomsActivity) h).onCreate(null);
        ((RoomList) h).onResume(); return h;
    }

    static SharedPreferences prefs() {
        ClassLoader l = ScreenTest.class.getClassLoader();
        Object ed = java.lang.reflect.Proxy.newProxyInstance(l, new Class<?>[]{SharedPreferences.Editor.class}, (p, m, x) -> { if (m.getName().startsWith("put")) store.put((String) x[0], x[1]); if (m.getName().equals("remove")) store.remove(x[0]); return m.getReturnType() == boolean.class ? (Object) true : m.getReturnType() == void.class ? null : p; });
        return (SharedPreferences) java.lang.reflect.Proxy.newProxyInstance(l, new Class<?>[]{SharedPreferences.class}, (p, m, x) -> m.getName().equals("edit") ? ed : m.getName().startsWith("get") && x != null ? (store.containsKey(x[0]) ? store.get(x[0]) : x[1]) : null);
    }

    static void handle(Socket c) throws Exception {
        InputStream in = c.getInputStream();
        while (true) {
            StringBuilder h = new StringBuilder(); int ch; while ((ch = in.read()) >= 0) { h.append((char) ch); if (h.toString().endsWith("\r\n\r\n")) break; } if (ch < 0) return;
            String q = h.toString(); int n = 0; for (String x : q.split("\r\n")) if (x.toLowerCase().startsWith("content-length:")) n = Integer.parseInt(x.substring(15).trim()); byte[] bb = new byte[n]; new DataInputStream(in).readFully(bb); String body = new String(bb, "UTF-8"); hits.add(q.split("\r\n")[0] + " " + body); boolean wrong = q.contains("/rooms/join") && !body.toLowerCase().contains("good");
            String o = down ? "{\"error\":\"Server error.\"}" : q.contains("/auth/me") ? "{\"user\":{\"username\":\"ann\"}}" : q.contains("/rooms/list") ? "{\"rooms\":" + rooms + "}" : wrong ? "{\"error\":\"Room not found. Check your code and try again.\"}" : q.contains("/rooms/join") ? "{\"room\":{\"id\":\"j1\",\"name\":\"Shared by a friend\",\"language\":\"lua\"}}" : q.contains("/rooms/create") ? "{\"room\":{\"id\":\"new1\",\"name\":\"Demo\",\"language\":\"rust\"}}" : "{}"; byte[] ob = o.getBytes("UTF-8");
            c.getOutputStream().write(("HTTP/1.1 " + (down ? 500 : wrong ? 404 : 200) + " X\r\nContent-Type: application/json\r\nContent-Length: " + ob.length + "\r\n\r\n").getBytes()); c.getOutputStream().write(ob); c.getOutputStream().flush();
        }
    }

    // ── A bare Android environment without a real window ─────────────────────

    static java.lang.reflect.Field f(Class<?> c, String n) throws Exception { java.lang.reflect.Field f = c.getDeclaredField(n); f.setAccessible(true); return f; }
    static ApplicationInfo info() { ApplicationInfo i = new ApplicationInfo(); i.packageName = i.processName = "com.codecollab.app"; i.targetSdkVersion = 34; return i; }
    /** This bare environment has no fixed-width font until the font list is loaded. */
    static void mono(java.lang.reflect.Field x) { try { x.setAccessible(true); x.set(null, Typeface.createFromFile("/system/fonts/DroidSansMono.ttf")); } catch (Exception e) { System.out.println("no fixed-width font: " + e); } }
    static Object fake(String n) throws Exception { return java.lang.reflect.Proxy.newProxyInstance(ScreenTest.class.getClassLoader(), new Class<?>[]{Class.forName(n)}, (p, m, x) -> { Class<?> r = m.getReturnType(); return r == boolean.class ? (Object) false : r == int.class ? (Object) 0 : r == float.class ? (Object) 1f : r == long.class ? (Object) 0L : null; }); }

    static void setUp() throws Exception {
        Looper.prepareMainLooper(); Method fonts = Typeface.class.getDeclaredMethod("loadPreinstalledSystemFontMap"); fonts.setAccessible(true); fonts.invoke(null); for (java.lang.reflect.Field x : Typeface.class.getDeclaredFields()) if (x.getName().equals("MONOSPACE")) mono(x);
        at = Class.forName("android.app.ActivityThread").getMethod("systemMain").invoke(null); sys = (Context) at.getClass().getMethod("getSystemContext").invoke(at);
        f(Class.forName("android.view.WindowManagerGlobal"), "sWindowManagerService").set(null, fake("android.view.IWindowManager"));
        try { Class<?> dc = Class.forName("com.mediatek.res.AsyncDrawableCache"); f(dc, "sFeatureConfig").set(null, "0"); f(dc, "sResolution").set(null, "1080"); ((ArrayList<?>) f(dc, "sPreloadList").get(null)).clear(); } catch (ClassNotFoundException notMediaTek) {}
        Class<?> bd = Class.forName("android.app.ActivityThread$AppBindData"); Constructor<?> bc = bd.getDeclaredConstructor(); bc.setAccessible(true); Object bind = bc.newInstance(); f(bd, "appInfo").set(bind, info()); f(bd, "processName").set(bind, "com.codecollab.app"); f(at.getClass(), "mBoundApplication").set(at, bind);
        Application app = new Application(); Method ab = ContextWrapper.class.getDeclaredMethod("attachBaseContext", Context.class); ab.setAccessible(true); ab.invoke(app, sys); f(at.getClass(), "mInitialApplication").set(at, app);
        for (String n : new String[]{"System", "Secure", "Global", "Config"}) { Object h = f(Class.forName("android.provider.Settings$" + n), "sProviderHolder").get(null); f(h.getClass(), "mContentProvider").set(h, fake("android.content.IContentProvider")); }
        if (!server) return;
        ServerSocket s = new ServerSocket(5199, 20, InetAddress.getByName("127.0.0.1"));
        Thread t = new Thread(() -> { while (true) try { Socket c = s.accept(); new Thread(() -> { try { handle(c); } catch (Exception e) {} }).start(); } catch (Exception e) {} }); t.setDaemon(true); t.start();
    }
}
