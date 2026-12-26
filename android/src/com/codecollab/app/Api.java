package com.codecollab.app;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

import org.json.JSONException;
import org.json.JSONObject;

/** Blocking calls to the CodeCollab REST API. */
public final class Api {
    public static final class Failure extends IOException {
        /** HTTP status, or 0 if the server couldn't be reached. */
        public final int status;
        public final JSONObject body;

        Failure(int status, String message, JSONObject body) {
            super(message);
            this.status = status;
            this.body = body;
        }
    }

    // The free server sleeps when idle and can take about a minute to wake.
    static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .build();

    private final String base, token;

    public Api(String server, String token) {
        this.base = server + "/api";
        this.token = token;
    }

    public JSONObject get(String path) throws Failure { return call("GET", path, null); }
    public JSONObject post(String path, JSONObject body) throws Failure { return call("POST", path, body); }
    public JSONObject patch(String path, JSONObject body) throws Failure { return call("PATCH", path, body); }
    public JSONObject delete(String path) throws Failure { return call("DELETE", path, null); }

    private JSONObject call(String method, String path, JSONObject body) throws Failure {
        Request.Builder request = new Request.Builder().url(base + path).method(method, body == null ? null
                : RequestBody.create(MediaType.parse("application/json"), body.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        if (token != null) request.header("Authorization", "Bearer " + token);
        int status;
        String text;
        try (Response response = HTTP.newCall(request.build()).execute()) {
            status = response.code();
            text = response.body().string();
        } catch (IOException e) {
            throw new Failure(0, "Can’t reach CodeCollab. Check your internet connection.", new JSONObject());
        }
        JSONObject json;
        try {
            json = new JSONObject(text);
        } catch (JSONException e) {
            json = new JSONObject();
            if (status < 300) throw new Failure(status, "The server sent an unexpected reply. Try again.", json);
        }
        if (status >= 300) throw new Failure(status, json.optString("error", "Server error (" + status + ")"), json);
        return json;
    }

    /** Builds a JSON object from alternating keys and values. */
    public static JSONObject json(Object... pairs) {
        JSONObject out = new JSONObject();
        try {
            for (int i = 0; i < pairs.length; i += 2) out.put((String) pairs[i], pairs[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return out;
    }
}
