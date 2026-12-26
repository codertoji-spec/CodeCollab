package com.codecollab.app.sync;

import com.codecollab.app.Api;

import io.socket.client.AckWithTimeout;
import io.socket.client.IO;
import io.socket.client.Socket;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

/** A live connection to one room: text sync, presence, chat and running code. Use from one thread. */
public final class RoomSession {
    /** Runs work on the thread that owns the session. */
    public interface Loop {
        void post(Runnable work);
        void later(Runnable work, long millis);
    }

    public interface Listener {
        void onRoom(String name, String language, boolean editor);
        void onLanguage(String language);
        void onUsers(List<User> users);
        void onReady();
        void onText(List<TextDoc.Change> changes);
        void onConnection(boolean online);
        void onSaveStatus(String status);
        void onError(String message, boolean signInAgain);
        void onChat(JSONObject message, boolean mine);
        void onNotice(String text);
        void onTyping(Set<String> names);
        void onCursor(String id, String name, JSONObject position, JSONObject selection);
        void onCursorGone(String id);
        void onOutput(Output output);
    }

    public static final class User {
        public final String id, name, role;

        User(JSONObject json) {
            id = json.optString("socketId");
            name = json.optString("username");
            role = json.optString("role");
        }
    }

    public static final class Output {
        public String output = "", error = "", compilerMessage = "", signal = "", transcript;
        public Integer exitCode;
        /** Empty when the run is over. */
        public String phase = "";
        public boolean stopped;
    }

    public interface Reply { void done(String error); }

    private static final class Edit {
        final byte[] update;
        int attempt;
        boolean sending;

        Edit(byte[] update) { this.update = update; }
    }

    private final String server, token, roomId;
    private final Loop loop;
    private final Listener listener;
    private final TextDoc doc = new TextDoc("monaco");
    private final List<Edit> pending = new ArrayList<>();
    private final Set<String> typing = new LinkedHashSet<>();
    private final Languages languages;

    private Socket socket;
    private boolean active = true, joined, editor, ended, typingSent;
    private int typingTurn;
    private String language = "javascript";
    private Output run;

    /** Starter code for each language. */
    public interface Languages { String template(String language); }

    public RoomSession(String server, String token, String roomId, Languages languages, Loop loop, Listener listener) {
        this.server = server;
        this.token = token;
        this.roomId = roomId;
        this.languages = languages;
        this.loop = loop;
        this.listener = listener;
    }

    public void open() {
        IO.Options options = new IO.Options();
        options.transports = new String[]{"websocket"};
        options.forceNew = true;
        options.auth = Collections.singletonMap("token", token);
        options.timeout = 60_000;
        socket = IO.socket(java.net.URI.create(server), options);

        on(Socket.EVENT_CONNECT, args -> socket.emit("join-room", Api.json("roomId", roomId)));
        on(Socket.EVENT_CONNECT_ERROR, args -> connectFailed(args.length > 0 ? args[0] : null));
        on(Socket.EVENT_DISCONNECT, args -> disconnected());
        on("session-ended", args -> {
            ended = true;
            editor = false;
            listener.onSaveStatus(pending.isEmpty() ? "" : "Unsaved");
            listener.onError(pending.isEmpty() ? "Your session ended. Sign in again."
                    : "Your session ended. Copy your unsaved edits before leaving.", true);
        });
        on("join-error", args -> listener.onError(object(args).optString("message", "Access denied to room."), false));
        on("room-state", args -> {
            JSONObject state = object(args);
            language = state.optString("language", language);
            editor = "editor".equals(state.optString("role"));
            listener.onRoom(state.optString("name", "Room"), language, editor);
            listener.onUsers(users(state.optJSONArray("users")));
        });
        on("yjs-init", args -> {
            joined = true;
            apply(args[0]);
            // A cleared document still has history. Only seed one that was never written.
            if (editor && doc.isNew()) {
                String template = languages.template(language);
                edit(0, 0, template);
                listener.onText(Collections.singletonList(new TextDoc.Change(0, 0, template)));
            }
            listener.onConnection(true);
            listener.onReady();
            for (Edit edit : new ArrayList<>(pending)) send(edit);
        });
        on("yjs-update", args -> apply(object(args).opt("update")));
        on("language-update", args -> {
            language = object(args).optString("language", language);
            listener.onLanguage(language);
        });
        on("users-update", args -> listener.onUsers(users(args[0] instanceof JSONArray ? (JSONArray) args[0] : null)));
        on("user-joined", args -> listener.onNotice(object(args).optString("username") + " joined"));
        on("user-left", args -> {
            String name = object(args).optString("username");
            listener.onNotice(name + " left");
            if (typing.remove(name)) listener.onTyping(typing);
        });
        on("cursor-update", args -> {
            JSONObject cursor = object(args);
            JSONObject position = cursor.optJSONObject("position");
            if (position != null) listener.onCursor(cursor.optString("socketId"), cursor.optString("username"), position, cursor.optJSONObject("selection"));
        });
        on("cursor-remove", args -> listener.onCursorGone(object(args).optString("socketId")));
        on("chat-message", args -> {
            JSONObject message = object(args);
            String name = message.optString("username");
            if (typing.remove(name)) listener.onTyping(typing);
            listener.onChat(message, message.optString("socketId").equals(socket.id()));
        });
        on("typing-update", args -> {
            JSONObject update = object(args);
            String name = update.optString("username");
            if (update.optBoolean("isTyping") ? typing.add(name) : typing.remove(name)) listener.onTyping(typing);
        });
        on("execution-result", args -> {
            if (run == null) listener.onOutput(result(object(args)));
        });
        on("interactive-run-event", args -> runEvent(object(args)));
        socket.connect();
    }

    public void close() {
        if (socket.connected()) socket.emit("leave-room", Api.json("roomId", roomId));
        active = false;
        socket.disconnect();
    }

    private interface Handler { void handle(Object[] args); }

    private void on(String event, Handler handler) {
        socket.on(event, args -> loop.post(() -> {
            if (active) handler.handle(args);
        }));
    }

    private static JSONObject object(Object[] args) {
        return args.length > 0 && args[0] instanceof JSONObject ? (JSONObject) args[0] : new JSONObject();
    }

    private static List<User> users(JSONArray json) {
        List<User> out = new ArrayList<>();
        for (int i = 0; json != null && i < json.length(); i++) {
            if (json.optJSONObject(i) != null) out.add(new User(json.optJSONObject(i)));
        }
        return out;
    }

    private void connectFailed(Object reason) {
        listener.onConnection(false);
        String message = reason instanceof JSONObject ? ((JSONObject) reason).optString("message") : "";
        if (message.equals("AUTH_DB_ERROR")) {
            loop.later(() -> { if (active) socket.connect(); }, 3000);
        } else if (message.startsWith("AUTH_")) {
            ended = true;
            listener.onError("Your session expired. Sign in again.", true);
        }
        // Anything else is a network problem; the client keeps retrying.
    }

    private void disconnected() {
        joined = false;
        for (Edit edit : pending) {
            edit.sending = false;
            edit.attempt++;
        }
        typing.clear();
        listener.onTyping(typing);
        listener.onConnection(false);
        if (!pending.isEmpty()) listener.onSaveStatus("Unsaved");
        if (run != null) finishRun(null, "\nConnection lost. Run again after reconnecting.");
    }

    // ── Text ─────────────────────────────────────────────────────────────────

    public String text() { return doc.toString(); }
    public boolean isEditor() { return editor; }
    public boolean hasUnsaved() { return !pending.isEmpty(); }
    public String language() { return language; }

    private void apply(Object data) {
        if (!(data instanceof byte[]) || ((byte[]) data).length == 0) return;
        try {
            List<TextDoc.Change> changes = doc.apply((byte[]) data);
            if (!changes.isEmpty()) listener.onText(changes);
        } catch (IllegalArgumentException | ArithmeticException | IndexOutOfBoundsException e) {
            editor = false;
            listener.onRoom("", language, false);
            listener.onError("This room contains content the app can’t read. Open it on the website.", false);
        }
    }

    /** Records an edit already shown on screen and sends it. */
    public void edit(int at, int remove, String insert) {
        Edit edit = new Edit(doc.replace(at, remove, insert));
        pending.add(edit);
        listener.onSaveStatus(joined ? "Saving…" : "Unsaved");
        send(edit);
    }

    private void send(Edit edit) {
        if (!active || !joined || ended || edit.sending || !pending.contains(edit)) return;
        edit.sending = true;
        int attempt = ++edit.attempt;
        Object[] payload = {Api.json("roomId", roomId, "update", edit.update)};
        socket.emit("yjs-update", payload, new AckWithTimeout(15_000) {
            @Override public void onSuccess(Object... args) { reply(args.length > 0 ? String.valueOf(args[0]) : ""); }
            @Override public void onTimeout() { reply("retry"); }

            private void reply(String status) {
                loop.post(() -> {
                    if (!active || edit.attempt != attempt) return;
                    edit.sending = false;
                    if (status.equals("saved")) {
                        pending.remove(edit);
                        if (pending.isEmpty()) listener.onSaveStatus("Saved");
                        return;
                    }
                    listener.onSaveStatus("Unsaved");
                    if (!status.equals("rejected")) loop.later(() -> send(edit), 5000);
                });
            }
        });
    }

    public void changeLanguage(String next) {
        language = next;
        socket.emit("language-change", Api.json("roomId", roomId, "language", next));
    }

    public void moveCursor(JSONObject position, JSONObject selection) {
        if (joined) socket.emit("cursor-move", Api.json("roomId", roomId, "position", position, "selection", selection));
    }

    public byte[] encodePosition(int index) { return doc.encodePosition(index); }
    public int decodePosition(byte[] position) { return doc.decodePosition(position); }

    // ── Chat ─────────────────────────────────────────────────────────────────

    /** Sends a message with optional "attachment" and "codeLink" fields. */
    public void chat(JSONObject message, Reply reply) {
        if (!joined) {
            reply.done("Reconnect to send a message.");
            return;
        }
        try {
            message.put("roomId", roomId);
        } catch (org.json.JSONException e) {
            throw new IllegalStateException(e);
        }
        typing(false);
        socket.emit("chat-message", new Object[]{message}, new AckWithTimeout(15_000) {
            @Override public void onSuccess(Object... args) {
                String error = args.length > 0 && args[0] instanceof String ? (String) args[0] : null;
                loop.post(() -> { if (active) reply.done(error); });
            }
            @Override public void onTimeout() {
                loop.post(() -> { if (active) reply.done("Couldn’t confirm delivery. Try again."); });
            }
        });
    }

    public void typing(boolean on) {
        int turn = ++typingTurn;
        if (on != typingSent && joined) {
            typingSent = on;
            socket.emit("typing", Api.json("roomId", roomId, "isTyping", on));
        }
        if (on) loop.later(() -> { if (active && turn == typingTurn) typing(false); }, 2000);
    }

    // ── Running code ─────────────────────────────────────────────────────────

    public boolean isRunning() { return run != null; }

    public void startRun() {
        if (run != null || !editor) return;
        run = new Output();
        run.transcript = "";
        run.phase = "connecting";
        if (!joined) {
            finishRun(null, "Connection lost. Run again after reconnecting.");
            return;
        }
        listener.onOutput(run);
        socket.emit("interactive-run-start", Api.json("roomId", roomId, "language", language, "code", text()));
    }

    public void sendInput(String line) {
        if (run == null || !run.phase.equals("running")) return;
        run.transcript += line + "\n";
        listener.onOutput(run);
        socket.emit("interactive-run-stdin", Api.json("data", line + "\n"));
    }

    public void endInput() {
        if (run == null || !run.phase.equals("running")) return;
        run.phase = "finishing";
        listener.onOutput(run);
        socket.emit("interactive-run-eof");
    }

    public void stopRun() {
        if (run != null) socket.emit("interactive-run-kill");
    }

    /** Shows a finished REST run to everyone else in the room. */
    public void shareResult(JSONObject result) {
        socket.emit("execution-result", Api.json("roomId", roomId, "result", result));
    }

    public static Output result(JSONObject json) {
        Output out = new Output();
        out.output = text(json, "output");
        out.error = text(json, "error");
        out.compilerMessage = text(json, "compilerMessage");
        out.signal = text(json, "signal");
        out.exitCode = json.opt("exitCode") instanceof Number ? json.optInt("exitCode") : null;
        return out;
    }

    private static String text(JSONObject json, String key) {
        return json.opt(key) instanceof String ? json.optString(key) : "";
    }

    private static String join(String a, String b) { return a.isEmpty() ? b : b.isEmpty() ? a : a + "\n" + b; }

    private void runEvent(JSONObject event) {
        if (run == null) return;
        switch (event.optString("type")) {
            case "status":
                run.phase = text(event, "phase");
                if (run.phase.isEmpty()) run.phase = "running";
                break;
            case "compiled":
                run.compilerMessage = join(run.compilerMessage, text(event, "compilerMessage"));
                run.error = join(run.error, text(event, "error"));
                run.transcript += text(event, "error");
                break;
            case "stdout":
                run.output += text(event, "data");
                run.transcript += text(event, "data");
                break;
            case "stderr":
                run.error += text(event, "data");
                run.transcript += text(event, "data");
                break;
            case "error": {
                String error = event.optString("error", "Execution error");
                run.error = join(run.error, error);
                run.transcript = join(run.transcript, error);
                break;
            }
            case "exit": {
                run.stopped = event.optBoolean("stopped");
                run.signal = text(event, "signal");
                Output done = finishRun(event.opt("exitCode") instanceof Number ? event.optInt("exitCode") : null, "");
                if (!done.stopped) {
                    shareResult(Api.json("output", done.output, "error", done.error, "compilerMessage", done.compilerMessage,
                            "exitCode", done.exitCode == null ? JSONObject.NULL : done.exitCode,
                            "signal", done.signal.isEmpty() ? JSONObject.NULL : done.signal, "runner", "web"));
                }
                return;
            }
            default:
                return;
        }
        listener.onOutput(run);
    }

    private Output finishRun(Integer exitCode, String note) {
        Output done = run;
        run = null;
        done.phase = "";
        done.exitCode = exitCode;
        done.transcript += note;
        listener.onOutput(done);
        return done;
    }
}
