package com.codecollab.app;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;

import com.codecollab.app.AuthView.Mode;

import org.json.JSONObject;

/** Sign-in screens, and the entry point for links into the app. */
public class AuthActivity extends Screen implements AuthView.Host, WelcomeView.Host {
    private static final long SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

    private AuthView view;
    /** The first-time pages, while they're on screen. */
    private WelcomeView welcome;
    private String resetToken;
    private boolean busy, night;
    private int attempt;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        night = isNight(getResources().getConfiguration());
        setContentView(view = new AuthView(this, this));
        if (!openLink(getIntent())) start();
    }

    private static boolean isNight(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Redraws the page in the new colors when the phone switches between light and dark. */
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (night == isNight(config)) return;
        night = !night;
        setTheme(R.style.BookTheme);
        int color = getColor(R.color.app_bg), light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(night ? decor.getSystemUiVisibility() & ~light : decor.getSystemUiVisibility() | light);
        AuthView old = view;
        view = new AuthView(this, this);
        view.setAddress(old.address());
        if (welcome != null) {
            showWelcome(welcome.page());
            return;
        }
        setContentView(view);
        view.show(old.mode());
        if (busy) view.setBusy(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openLink(intent);
    }

    @Override
    public void onBackPressed() {
        if (welcome != null) {
            if (!welcome.back()) super.onBackPressed();
            return;
        }
        if (view.mode() == Mode.LOGIN || view.mode() == Mode.USERNAME) super.onBackPressed();
        else show(Mode.LOGIN);
    }

    private void start() {
        if (token() != null) goHome();
        else if (prefs().getBoolean("welcomed", false)) show(Mode.LOGIN);
        else showWelcome(0);
    }

    private void showWelcome(int page) { setContentView(welcome = new WelcomeView(this, page, this)); }

    @Override
    public void welcomed(Mode next) {
        prefs().edit().putBoolean("welcomed", true).apply();
        show(next);
    }

    private void goHome() {
        // Anyone who has signed in doesn't need the welcome pages after signing out.
        prefs().edit().putBoolean("welcomed", true).apply();
        startActivity(new Intent(this, HomeActivity.class));
        finish();
    }

    private boolean openLink(Intent intent) {
        Uri uri = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || uri == null || uri.getPath() == null) return false;
        String path = uri.getPath();
        if (path.equals("/reset-password") && uri.getQueryParameter("token") != null) {
            resetToken = uri.getQueryParameter("token");
            show(Mode.RESET);
            return true;
        }
        if (path.startsWith("/room/")) {
            if (token() == null) {
                show(Mode.LOGIN);
                say("Sign in, then open the room link again.", false);
                return true;
            }
            startActivity(new Intent(this, HomeActivity.class));
            openRoom(uri.getLastPathSegment(), "");
            finish();
            return true;
        }
        if (path.equals("/auth/google/success")) return finishGoogle(uri);
        return false;
    }

    private boolean finishGoogle(Uri uri) {
        // Accept a sign-in only if this app asked for one, so a stray link can't switch accounts.
        long age = System.currentTimeMillis() - prefs().getLong("googleStarted", 0);
        prefs().edit().remove("googleStarted").apply();
        Uri values = Uri.parse("https://x/?" + uri.getEncodedFragment());
        String token = values.getQueryParameter("token");
        if (age < 0 || age > SIGN_IN_WINDOW_MS || token == null) {
            if (token() != null) return false;
            show(Mode.LOGIN);
            say("That sign-in link has expired. Please try again.", true);
            return true;
        }
        prefs().edit().putString("token", token).apply();
        if ("true".equals(values.getQueryParameter("isNew"))) show(Mode.USERNAME);
        else goHome();
        return true;
    }

    private void show(Mode next) {
        attempt++;
        busy = false;
        if (welcome != null) {
            welcome = null;
            setContentView(view);
        }
        view.show(next);
    }

    private void say(String text, boolean error) { view.say(text, error); }

    @Override
    public void submit(Mode sent, String email, String name, String password) {
        send(api -> {
            switch (sent) {
                case SIGNUP: return api.post("/auth/register", Api.json("username", name, "email", email, "password", password));
                case CODE: return api.post("/auth/verify-otp", Api.json("email", email, "otp", name));
                case FORGOT: return api.post("/auth/forgot-password", Api.json("email", email));
                case USERNAME: return api.post("/auth/set-username", Api.json("username", name));
                case RESET: return api.post("/auth/reset-password", Api.json("token", resetToken, "newPassword", password));
                default: return api.post("/auth/login", Api.json("email", email, "password", password));
            }
        }, reply -> {
            if (reply.has("token")) {
                prefs().edit().putString("token", reply.getString("token")).apply();
                goHome();
            } else if (sent == Mode.USERNAME) {
                goHome();
            } else if (sent == Mode.SIGNUP) {
                show(Mode.CODE);
            } else if (sent == Mode.RESET) {
                show(Mode.LOGIN);
                say("Password saved. Sign in with your new password.", false);
            } else {
                say(reply.optString("message"), false);
            }
        });
    }

    @Override
    public void resend() {
        String email = view.address();
        send(api -> api.post("/auth/resend-otp", Api.json("email", email)), reply -> say("A new code is on its way.", false));
    }

    private void send(Call call, Done<JSONObject> ok) {
        if (busy) return;
        busy = true;
        int current = ++attempt;
        say(null, false);
        view.setBusy(true);
        main.postDelayed(() -> {
            if (busy && current == attempt) say("Waking up the server. This can take about a minute.", false);
        }, 5000);
        request(call, reply -> {
            if (current != attempt) return;
            finishSending();
            ok.run(reply);
        }, error -> {
            if (current != attempt) return;
            finishSending();
            if (error.body.optBoolean("requireOtp")) show(Mode.CODE);
            say(error.getMessage() + (error.status == 403 && view.mode() == Mode.CODE ? ". Enter your code or send a new one." : ""), true);
        });
    }

    private void finishSending() {
        busy = false;
        attempt++;
        view.setBusy(false);
        say(null, false);
    }

    // ── Google ───────────────────────────────────────────────────────────────

    @Override
    public void google() {
        if (busy) return;
        if (Build.VERSION.SDK_INT < 34 || !GoogleAccounts.pick(this, this::signInWithGoogle, this::offerBrowser)) startGoogleInBrowser();
    }

    private void signInWithGoogle(String idToken) {
        send(api -> {
            try {
                return api.post("/auth/google/token", Api.json("idToken", idToken));
            } catch (Api.Failure e) {
                // The server doesn't have this route yet.
                if (e.status == 404) return new JSONObject();
                throw e;
            }
        }, reply -> {
            if (!reply.has("token")) {
                offerBrowser();
                return;
            }
            prefs().edit().putString("token", reply.getString("token")).apply();
            if (reply.optBoolean("isNew")) show(Mode.USERNAME);
            else goHome();
        });
    }

    private void offerBrowser() {
        if (isFinishing()) return;
        new AlertDialog.Builder(this).setMessage("Google sign-in isn’t available in the app right now. You can use your browser instead.")
                .setPositiveButton("Open browser", (d, w) -> startGoogleInBrowser())
                .setNegativeButton("Cancel", null).show();
    }

    /** Opens Google sign-in in a browser and waits for the link back. */
    private void startGoogleInBrowser() {
        if (Build.VERSION.SDK_INT >= 31 && !handlesSiteLinks()) {
            new AlertDialog.Builder(this)
                    .setTitle("One-time setup for Google sign-in")
                    .setMessage("So Google can send you back to this app, allow it to open CodeCollab links:\n\n"
                            + "1. Turn on “Open supported links”\n"
                            + "2. Tap “Add link” and select " + SITE_HOST + "\n"
                            + "3. Come back and tap Google sign-in again")
                    .setPositiveButton("Open settings", (d, w) -> open(new Intent(
                            Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, Uri.parse("package:" + getPackageName()))))
                    .setNegativeButton("Cancel", null)
                    .show();
            return;
        }
        prefs().edit().putLong("googleStarted", System.currentTimeMillis()).apply();
        Bundle session = new Bundle();
        session.putBinder("android.support.customtabs.extra.SESSION", null);
        open(new Intent(Intent.ACTION_VIEW, Uri.parse(SERVER + "/api/auth/google")).putExtras(session));
    }

    private boolean handlesSiteLinks() {
        try {
            DomainVerificationManager links = getSystemService(DomainVerificationManager.class);
            DomainVerificationUserState state = links == null ? null : links.getDomainVerificationUserState(getPackageName());
            if (state == null || !state.isLinkHandlingAllowed()) return false;
            Integer host = state.getHostToStateMap().get(SITE_HOST);
            return host != null && host != DomainVerificationUserState.DOMAIN_STATE_NONE;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            toast("No browser is available.");
        }
    }
}
