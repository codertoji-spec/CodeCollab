package com.codecollab.app;

import static com.codecollab.app.ScreenTest.*;

import android.content.res.Resources; import android.view.*; import android.widget.*;
import com.codecollab.app.sync.*;
import java.util.*;
import org.json.*;

/** Drives the editor screen with made-up room events. The live connection itself isn't tested here. */
public class RoomTest {
    static class Room extends RoomActivity {
        Resources r; List<String> toasts = new ArrayList<>();
        public Resources getResources() { return r == null ? super.getResources() : r; }
        View held;
        @Override android.app.AlertDialog.Builder dialog() { return new android.app.AlertDialog.Builder(this) { @Override public android.app.AlertDialog.Builder setView(View v) { held = v; return super.setView(v); } }; }
        @Override void toast(String t) { toasts.add(t); }
        @Override public Object getSystemService(String n) { return n.equals("sensor") ? null : super.getSystemService(n); }
    }

    static final String CODE = "// Say hello to everyone\nfunction greet(name) {\n    const text = `Hello, ${name}!`;\n    return text;\n}\n\nfor (let i = 0; i < 3; i++) {\n    console.log(greet(\"friend \" + i));\n}\n";

    public static void main(String[] a) {
        apk = a[0]; out = a[1]; server = false; store.put("token", "t");
        try { setUp(); test(); } catch (Throwable t) { for (Throwable x = t; x != null; x = x.getCause()) { System.out.println(x); for (int i = 0; i < Math.min(14, x.getStackTrace().length); i++) System.out.println("  " + x.getStackTrace()[i]); } fails++; }
        System.out.println(fails + " failed (editor)"); System.exit(fails);
    }

    static RoomSession session(Room h) throws Exception { return (RoomSession) f(RoomActivity.class, "session").get(h); }
    static Object get(Room h, String n) throws Exception { return f(RoomActivity.class, n).get(h); }
    static CodeEditor editor(Room h) throws Exception { return (CodeEditor) get(h, "editor"); }

    static List<RoomSession.User> users(String... names) throws Exception {
        List<RoomSession.User> l = new ArrayList<>(); java.lang.reflect.Constructor<RoomSession.User> c = RoomSession.User.class.getDeclaredConstructor(JSONObject.class); c.setAccessible(true);
        for (String n : names) l.add(c.newInstance(new JSONObject().put("socketId", "s-" + n).put("username", n).put("role", n.equals("meera") ? "viewer" : "editor"))); return l;
    }

    static TextDoc.Change change() throws Exception { java.lang.reflect.Constructor<TextDoc.Change> c = TextDoc.Change.class.getDeclaredConstructor(int.class, int.class, String.class); c.setAccessible(true); return c.newInstance(0, 0, CODE); }

    static Room room(boolean night, float scale, boolean canEdit) throws Exception {
        Room h = open(new Room(), night, scale); draw(h, "room-loading"); pump(300);
        RoomSession s = session(h); s.close(); f(RoomSession.class, "editor").set(s, canEdit); f(RoomSession.class, "joined").set(s, true);
        h.onRoom("Physics simulation", "javascript", canEdit); h.onConnection(true); h.onUsers(users("ann", "ravi", "meera"));
        s.edit(0, 0, CODE); h.onText(Collections.singletonList(change())); h.onSaveStatus("Saved"); h.onReady(); pump(500); draw(h, "x"); pump(300); color(h); return h;
    }

    /** Coloring normally runs a moment after the view is on screen. */
    static void color(Room h) throws Exception { java.lang.reflect.Method m = CodeEditor.class.getDeclaredMethod("highlight"); m.setAccessible(true); m.invoke(editor(h)); }

    static JSONObject message(String who, String text) throws Exception { return new JSONObject().put("socketId", "s-" + who).put("username", who).put("message", text).put("timestamp", "2026-12-26T19:30:00Z"); }
    static RoomSession.Output output(String text, String phase, Integer exit) { RoomSession.Output o = new RoomSession.Output(); o.transcript = text; o.phase = phase; o.exitCode = exit; return o; }

    static void test() throws Exception {
        Room h = room(true, 1, true); CodeEditor e = editor(h);
        ok(find(h, "Physics simulation") != null && find(h, "Saved") != null, "name and state are shown"); ok(((View) get(h, "loading")).getVisibility() == View.GONE, "loading goes away"); ok(e.getText().toString().equals(CODE), "code is shown");
        h.onCursor("s-ravi", "ravi", new JSONObject("{\"lineNumber\":4,\"column\":12}"), null); e.requestFocus(); e.setSelection(CODE.indexOf("text ="));
        pump(200); draw(h, "room-dark"); pump(2600); draw(h, "room-quiet"); ok(find(h, "Run") != null && ((View) get(h, "keys")).getVisibility() == View.GONE, "bar with Run while not typing");

        draw(h, "x", 1300); pump(100); draw(h, "room-keys", 1300); ok(((View) get(h, "keys")).getVisibility() == View.VISIBLE && ((View) get(h, "bar")).getVisibility() == View.GONE, "keys show above the keyboard");
        int at = e.getSelectionStart(); tap(h, "{"); ok(e.getText().charAt(at) == '{' && session(h).text().charAt(at) == '{', "a key types and is sent"); tap(h, "→"); ok(e.getSelectionStart() == at + 2, "arrow moves the cursor");
        View undo = ((List<View>) get(h, "undos")).get(0); ok(undo.isEnabled(), "undo is on"); undo.performClick(); ok(e.getText().toString().equals(CODE) && session(h).text().equals(CODE), "undo takes it back");
        draw(h, "x"); pump(100); ok(((View) get(h, "bar")).getVisibility() == View.VISIBLE, "bar returns with the keyboard gone");

        h.onOutput(output("Hello, friend 0!\nHello, friend 1!\n", "running", null)); pump(400); draw(h, "room-running"); ok(find(h, "Running") != null && ((View) get(h, "inputRow")).getVisibility() == View.VISIBLE, "output opens with an input box");
        View body = (View) get(h, "consoleBody"); int usual = body.getHeight(); View head = (View) body.getParent(); head = ((ViewGroup) head).getChildAt(0);
        drag(head, 900, 300); pump(400); draw(h, "x"); ok(body.getHeight() > usual * 2, "dragging up makes it tall " + usual + " " + body.getHeight()); draw(h, "room-tall");
        h.onOutput(output("Hello, friend 0!\nHello, friend 1!\nHello, friend 2!\n", "", 0)); pump(200); ok(find(h, "Finished") != null, "a finished run says so");
        h.onOutput(output("TypeError: greet is not a function\n", "", 1)); pump(600); ok(find(h, "Exit code 1") != null, "a failed run says so"); drag(head, 300, 1700); pump(500); ok(((View) get(h, "consolePanel")).getVisibility() == View.GONE, "dragging down closes it");
        tap(h, "Output"); pump(400); draw(h, "room-output"); ok(((View) get(h, "consolePanel")).getVisibility() == View.VISIBLE, "Output opens it again"); draw(h, "x", 1300); pump(100); ok(((View) get(h, "consolePanel")).getVisibility() == View.GONE, "typing makes room for the code"); draw(h, "x"); pump(100);

        h.onChat(message("ravi", "Should we print the time too?"), false); pump(400); draw(h, "room-peek"); ok(find(h, "Should we print") != null && ((TextView) get(h, "unreadBadge")).getText().toString().equals("1"), "a message peeks in and is counted"); pump(4000); ok(((View) get(h, "peek")).getVisibility() == View.GONE, "and leaves again");
        ((View) get(h, "chatButton")).performClick(); pump(500); h.onNotice("meera joined"); h.onChat(message("ann", "Yes, good idea. I’ll add it to the loop."), true); JSONObject link = message("ravi", "This line"); link.put("codeLink", new JSONObject().put("line", 8).put("language", "javascript")); h.onChat(link, false); pump(500); draw(h, "room-chat");
        ok(((View) get(h, "unreadBadge")).getVisibility() == View.GONE && ((View) get(h, "chat")).getTranslationY() == 0, "chat slides in and clears the count"); h.onBackPressed(); pump(500); ok(((View) get(h, "chat")).getVisibility() == View.GONE, "back closes the chat");

        f(RoomSession.class, "language").set(session(h), "python"); h.onLanguage("python"); color(h); pump(500); ok("python".equals(get(h, "covered")) && e.getText().getSpans(0, e.length(), android.text.style.ForegroundColorSpan.class).length > 5, "the book follows the language"); h.onSaveStatus("Unsaved"); h.onConnection(false); draw(h, "room-offline"); ok(find(h, "You’re offline") != null && find(h, "Reconnecting") != null, "being offline is explained"); ok(e.colorOf("s-ravi") == e.colorOf("s-ravi") && e.colorOf("s-ravi") != e.colorOf("s-ann"), "everyone keeps one color");

        for (String n : new String[]{"showUsers", "showLanguages"}) {
            // No window can open here, so what the dialog holds is drawn on its own.
            java.lang.reflect.Method m = RoomActivity.class.getDeclaredMethod(n); m.setAccessible(true);
            try { m.invoke(h); } catch (java.lang.reflect.InvocationTargetException x) { ok(String.valueOf(x.getCause().getMessage()).contains("Adding window failed"), n + " gets as far as its window " + x.getCause().getMessage()); }
            View v = h.held; if (v.getParent() != null) ((ViewGroup) v.getParent()).removeView(v); h.setContentView(v); draw(h, "x", 700); pump(900); draw(h, "room-" + n, 700);
        }
        for (boolean dark : new boolean[]{true, false}) { h = room(dark, 1, true); CodeEditor w = editor(h); SideSlider bar = (SideSlider) get(h, "slider"); bar.follow(); ok(bar.getVisibility() == View.GONE, "no slider when every line fits");
            w.setSelection(0); w.type("const report = { city: \"Pune\", temperature: 31, humidity: 64, summary: \"warm and a little cloudy\" };\n"); w.setSelection(0); w.scrollTo(0, 0); draw(h, "x"); bar.follow(); draw(h, "x"); bar.follow(); ok(bar.getVisibility() == View.VISIBLE && bar.getMax() > 0, "a long line brings the slider " + bar.getMax()); draw(h, "slider-start" + dark);
            drag(bar, false, bar.getWidth()); ok(w.getScrollX() == bar.getMax() && w.getScrollY() == 0, "sliding right shows the end of the line " + w.getScrollX()); draw(h, "slider-end" + dark); drag(bar, true, 0); ok(w.getScrollX() == 0, "and sliding left goes back"); w.scrollTo(120, 0); bar.follow(); ok(bar.getProgress() == 120, "the slider follows a swipe on the code"); }
        h = room(false, 1, true); editor(h).requestFocus(); h.onCursor("s-ravi", "ravi", new JSONObject("{\"lineNumber\":4,\"column\":12}"), null); h.onOutput(output("Hello, friend 0!\n", "", 0)); pump(500); draw(h, "x"); pump(300); draw(h, "room-light");
        ((View) get(h, "chatButton")).performClick(); pump(400); h.onChat(message("ravi", "Hi!"), false); h.onChat(message("ann", "Hello"), true); pump(500); draw(h, "room-chat-light");
        h = room(true, 1.5f, true); draw(h, "room-bigtext");
        h = room(true, 1, false); draw(h, "room-view"); ok(find(h, "View only") != null && ((View) get(h, "run")).getVisibility() == View.GONE && ((View) ((List<View>) get(h, "undos")).get(0)).getVisibility() == View.GONE, "viewers can't edit or run"); CodeEditor v = editor(h); v.type("x"); ok(v.getText().toString().equals(CODE), "and can't type");
    }

    static void drag(View v, boolean left, float to) { float from = left ? v.getWidth() - 1 : 1; for (int k = 0; k <= 10; k++) { MotionEvent m = MotionEvent.obtain(0, k * 16, k == 0 ? 0 : k == 10 ? 1 : 2, from + (to - from) * Math.min(k, 9) / 9, v.getHeight() / 2f, 0); v.dispatchTouchEvent(m); m.recycle(); } }

    static void drag(View v, float a, float b) { for (int k = 0; k <= 10; k++) { MotionEvent m = MotionEvent.obtain(0, k * 16, k == 0 ? 0 : k == 10 ? 1 : 2, 500, a + (b - a) * Math.min(k, 9) / 9, 0); v.dispatchTouchEvent(m); m.recycle(); } }
}
