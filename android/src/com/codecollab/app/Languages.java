package com.codecollab.app;

import android.content.Context;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

import org.json.JSONException;
import org.json.JSONObject;

/** The website's language list, stored in res/raw/languages.json. */
final class Languages {
    private static Languages instance;
    private final JSONObject all;

    private Languages(JSONObject all) { this.all = all; }

    static Languages get(Context c) {
        if (instance == null) {
            try (InputStream in = c.getResources().openRawResource(R.raw.languages)) {
                byte[] bytes = new byte[in.available()];
                new java.io.DataInputStream(in).readFully(bytes);
                instance = new Languages(new JSONObject(new String(bytes, StandardCharsets.UTF_8)));
            } catch (IOException | JSONException e) {
                throw new IllegalStateException(e);
            }
        }
        return instance;
    }

    private JSONObject entry(String key) {
        JSONObject entry = all.optJSONObject(key);
        return entry == null ? new JSONObject() : entry;
    }

    String name(String key) { return entry(key).optString("name", key); }
    String template(String key) { return entry(key).optString("template"); }
    /** True if this language can take input while it runs. */
    boolean interactive(String key) { return entry(key).optBoolean("web") && !key.equals("brainfuck"); }
    String runner(String key) { return entry(key).optBoolean("web") ? "web" : "jdoodle"; }

    List<String> listed() {
        List<String> out = new ArrayList<>();
        for (Iterator<String> keys = all.keys(); keys.hasNext(); ) {
            String key = keys.next();
            if (entry(key).optBoolean("listed")) out.add(key);
        }
        return out;
    }

    boolean isTemplate(String code) {
        for (Iterator<String> keys = all.keys(); keys.hasNext(); ) {
            if (template(keys.next()).trim().equals(code.trim())) return true;
        }
        return false;
    }
}
