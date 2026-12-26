package com.codecollab.app;

import android.content.Context;
import android.text.InputFilter;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.method.PasswordTransformationMethod;
import android.text.style.ForegroundColorSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** The sign-in pages. Checks what was typed and leaves the rest to its host. */
final class AuthView extends ScrollView {
    enum Mode { LOGIN, SIGNUP, CODE, FORGOT, USERNAME, RESET }

    interface Host {
        void submit(Mode mode, String email, String name, String password);
        void google();
        void resend();
    }

    private final Host host;
    private final LinearLayout form;
    private final Look look;
    private BooksView books;
    private TextView notice;
    private Button submit;
    private Field email, name, password;
    private Mode mode = Mode.LOGIN;
    private String address = "";

    AuthView(Context context, Host host) {
        super(context);
        this.host = host;
        look = new Look(context);
        setFillViewport(true);
        setBackgroundColor(color(R.color.app_bg));
        FrameLayout center = new FrameLayout(context);
        form = new LinearLayout(context) {
            @Override
            protected void onMeasure(int width, int height) {
                // Keep a comfortable line length on tablets.
                super.onMeasure(MeasureSpec.makeMeasureSpec(Math.min(MeasureSpec.getSize(width), dp(448)), MeasureSpec.EXACTLY), height);
            }
        };
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(24), dp(16), dp(24), dp(16));
        center.addView(form, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        addView(center);
    }

    Mode mode() { return mode; }
    String address() { return email == null ? address : email.value().trim(); }
    void setAddress(String value) { address = value; }

    @Override
    protected void onMeasure(int width, int height) {
        // The keyboard leaves little room, so the fields come first.
        if (books != null) Ui.show(books, MeasureSpec.getSize(height) >= dp(600));
        super.onMeasure(width, height);
    }

    // ── Pages ────────────────────────────────────────────────────────────────

    void show(Mode next) {
        address = address();
        mode = next;
        form.removeAllViews();
        books = null;
        email = name = password = null;

        String title, detail, action;
        switch (mode) {
            case SIGNUP: title = "Create an account"; detail = "Write and run code with other people, live."; action = "Create account"; break;
            case CODE: title = "Check your email"; detail = "Enter the 6-digit code we sent to " + address + "."; action = "Verify email"; break;
            case FORGOT: title = "Reset your password"; detail = "We’ll email you a link that works for 15 minutes."; action = "Send reset link"; break;
            case USERNAME: title = "Choose a username"; detail = "Other people see this name in your rooms."; action = "Save username"; break;
            case RESET: title = "Set a new password"; detail = "This signs you out on your other devices."; action = "Save password"; break;
            default: title = "Sign in to CodeCollab"; detail = "Open your rooms, or join one with a code."; action = "Sign in";
        }
        if (mode == Mode.LOGIN || mode == Mode.SIGNUP) form.addView(books = new BooksView(getContext()), below(0));

        SpannableString heading = new SpannableString(title);
        int brand = title.indexOf("CodeCollab");
        if (brand >= 0) heading.setSpan(new ForegroundColorSpan(color(R.color.app_accent)), brand, title.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        TextView head = look.heading(heading, 32);
        head.setGravity(Gravity.CENTER);
        form.addView(head, below(12));
        TextView sub = look.text(detail, 16, Look.REGULAR, R.color.app_muted);
        sub.setGravity(Gravity.CENTER);
        form.addView(sub, below(4));

        notice = look.text("", 15, Look.MEDIUM, R.color.app_ink);
        notice.setPadding(dp(16), dp(12), dp(16), dp(12));
        notice.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        notice.setVisibility(GONE);
        form.addView(notice, below(16));

        if (mode == Mode.SIGNUP || mode == Mode.USERNAME) {
            name = new Field(look, "Username", "coder_sam", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS, AUTOFILL_HINT_USERNAME, null);
            name.input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(50)});
            add(name, name.input);
        } else if (mode == Mode.CODE) {
            name = new Field(look, "Verification code", "000000", InputType.TYPE_CLASS_NUMBER, null, null);
            name.input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(6)});
            name.input.setTextSize(24);
            name.input.setLetterSpacing(0.3f);
            name.input.setGravity(Gravity.CENTER);
            add(name, name.input);
        }
        if (mode == Mode.LOGIN || mode == Mode.SIGNUP || mode == Mode.FORGOT) {
            email = new Field(look, "Email", "name@example.com", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, AUTOFILL_HINT_EMAIL_ADDRESS, null);
            email.input.setText(address);
            email.input.setOnFocusChangeListener((v, focused) -> {
                if (!focused && !email.value().trim().isEmpty()) checkEmail();
            });
            add(email, email.input);
        }
        if (mode == Mode.LOGIN || mode == Mode.SIGNUP || mode == Mode.RESET) addPassword();

        submit = look.button(action, true, this::submit);
        form.addView(submit, below(24));
        addFooter();
        (password != null ? password : email != null ? email : name).onDone(this::submit);
        scrollTo(0, 0);
        if (books != null && isAttachedToWindow()) books.fanOut();
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (books != null) books.fanOut();
    }

    private void add(Field field, View input) { form.addView(field.place(input), below(field.gap())); }

    private void addPassword() {
        TextView forgot = null;
        if (mode == Mode.LOGIN) {
            forgot = look.link("Forgot password?", () -> show(Mode.FORGOT));
            forgot.setPadding(dp(12), 0, 0, 0);
        }
        password = new Field(look, mode == Mode.RESET ? "New password" : "Password", mode == Mode.LOGIN ? "" : "At least 6 characters",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, AUTOFILL_HINT_PASSWORD, forgot);
        EditText input = password.input;
        look.style(input, 16, Look.REGULAR, R.color.app_ink);
        int revealWidth = dp(32) + Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 44, getResources().getDisplayMetrics()));
        input.setPadding(dp(16), dp(12), revealWidth, dp(12));

        FrameLayout box = new FrameLayout(getContext());
        box.addView(input);
        TextView[] reveal = new TextView[1];
        reveal[0] = look.link("Show", () -> {
            boolean hidden = input.getTransformationMethod() != null;
            int at = input.getSelectionEnd();
            input.setTransformationMethod(hidden ? null : PasswordTransformationMethod.getInstance());
            input.setSelection(Math.max(0, at));
            reveal[0].setText(hidden ? "Hide" : "Show");
            reveal[0].setContentDescription(hidden ? "Hide password" : "Show password");
        });
        reveal[0].setContentDescription("Show password");
        reveal[0].setGravity(Gravity.CENTER);
        box.addView(reveal[0], new FrameLayout.LayoutParams(revealWidth, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.END | Gravity.CENTER_VERTICAL));
        add(password, box);
    }

    private void addFooter() {
        if (mode == Mode.LOGIN || mode == Mode.SIGNUP) {
            LinearLayout or = Ui.row(getContext());
            TextView word = look.text("or", 14, Look.REGULAR, R.color.app_muted);
            word.setPadding(dp(16), 0, dp(16), 0);
            or.addView(look.rule(), new LinearLayout.LayoutParams(0, dp(1), 1));
            or.addView(word);
            or.addView(look.rule(), new LinearLayout.LayoutParams(0, dp(1), 1));
            form.addView(or, below(12));
            form.addView(googleButton(), below(12));
        }
        switch (mode) {
            case LOGIN: footer("New to CodeCollab?", "Create an account", Mode.SIGNUP); break;
            case SIGNUP: footer("Already have an account?", "Sign in", Mode.LOGIN); break;
            case CODE:
                TextView again = look.link("Send a new code", host::resend);
                again.setGravity(Gravity.CENTER);
                form.addView(again, below(8));
                footer("Wrong email?", "Change it", Mode.SIGNUP);
                break;
            case FORGOT: footer("Remembered it?", "Back to sign in", Mode.LOGIN); break;
            case RESET: footer("Changed your mind?", "Back to sign in", Mode.LOGIN); break;
            default: break;
        }
    }

    private void footer(String question, String action, Mode target) {
        // One line of text, so it wraps cleanly when the phone's text is large.
        SpannableString line = new SpannableString(question + " " + action);
        line.setSpan(new ForegroundColorSpan(color(R.color.app_muted)), 0, question.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        TextView link = look.link(line, () -> show(target));
        link.setGravity(Gravity.CENTER);
        form.addView(link, below(8));
    }

    // ── Input ────────────────────────────────────────────────────────────────

    private boolean checkEmail() {
        return email.complain(email.value().trim().matches("\\S+@\\S+\\.\\S+") ? null : "Enter an email like name@example.com.");
    }

    private void submit() {
        if (!submit.isEnabled()) return;
        say(null, false);
        boolean ok = true;
        String who = name == null ? "" : name.value().trim(), secret = password == null ? "" : password.value();
        if (mode == Mode.CODE) ok = name.complain(who.length() == 6 ? null : "Enter all 6 digits.");
        else if (name != null) ok = name.complain(who.length() >= 3 ? null : "Use at least 3 characters.");
        if (email != null) ok &= checkEmail();
        if (mode == Mode.LOGIN) ok &= password.complain(secret.isEmpty() ? "Enter your password." : null);
        else if (password != null) ok &= password.complain(secret.length() >= 6 ? null : "Use at least 6 characters.");
        if (ok) host.submit(mode, address(), who, secret);
        else for (Field field : new Field[]{name, email, password}) {
            if (field != null && field.input.isActivated()) {
                field.input.requestFocus();
                break;
            }
        }
    }

    /** Shows a message above the form, or clears it. */
    void say(String message, boolean error) {
        notice.setText(message);
        Ui.show(notice, message != null);
        notice.setTextColor(color(error ? R.color.app_error : R.color.app_ok));
        notice.setBackground(look.shape(color(error ? R.color.app_error_bg : R.color.app_ok_bg), 0, 12));
        if (message != null) smoothScrollTo(0, 0);
    }

    void setBusy(boolean busy) {
        submit.setEnabled(!busy);
        submit.setAlpha(busy ? 0.7f : 1);
        if (busy) {
            submit.setTag(submit.getText());
            submit.setText("One moment…");
        } else if (submit.getTag() != null) {
            submit.setText((CharSequence) submit.getTag());
        }
    }

    /** Centers the logo and label together, which a compound drawable can't do. */
    private View googleButton() {
        LinearLayout row = Ui.row(getContext());
        row.setGravity(Gravity.CENTER);
        row.setMinimumHeight(dp(52));
        row.setBackground(look.outlined(26));
        ImageView logo = new ImageView(getContext());
        logo.setImageResource(R.drawable.ic_google);
        row.addView(logo, new LinearLayout.LayoutParams(dp(20), dp(20)));
        TextView label = look.text("Continue with Google", 16, Look.SEMIBOLD, R.color.app_ink);
        label.setPadding(dp(12), 0, 0, 0);
        row.addView(label);
        Ui.asButton(row);
        row.setOnClickListener(v -> host.google());
        return row;
    }

    private int dp(float value) { return look.dp(value); }
    private int color(int id) { return look.color(id); }
    private LinearLayout.LayoutParams below(int gap) { return Ui.wide(getContext(), gap); }
}
