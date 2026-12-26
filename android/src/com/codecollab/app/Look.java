package com.codecollab.app;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageButton;
import android.widget.TextView;

/** The website's look for native views, in the phone's light or dark colors. */
final class Look {
    static final int REGULAR = 400, MEDIUM = 500, SEMIBOLD = 600;

    final Context context;
    private final Typeface font;

    Look(Context context) {
        this.context = context;
        font = context.getResources().getFont(R.font.space_grotesk);
    }

    int dp(float value) { return Ui.dp(context, value); }
    int color(int id) { return context.getColor(id); }
    private int faint(int id, int alpha) { return color(id) & 0x00FFFFFF | alpha << 24; }

    void style(TextView view, float size, int weight, int color) {
        view.setTextSize(size);
        view.setTextColor(color(color));
        view.setTypeface(font);
        view.setFontVariationSettings("'wght' " + weight);
    }

    TextView text(CharSequence value, float size, int weight, int color) {
        TextView view = new TextView(context);
        view.setText(value);
        style(view, size, weight, color);
        return view;
    }

    TextView heading(CharSequence value, float size) {
        TextView view = text(value, size, SEMIBOLD, R.color.app_ink);
        view.setLetterSpacing(-0.045f);
        view.setAccessibilityHeading(true);
        return view;
    }

    Button button(String label, boolean primary, Runnable action) {
        int ink = primary ? R.color.app_on_primary : R.color.app_ink;
        Button view = new Button(context);
        view.setText(label);
        view.setAllCaps(false);
        Feel.press(view);
        style(view, 16, SEMIBOLD, ink);
        view.setMinHeight(dp(52));
        view.setPadding(dp(16), 0, dp(16), 0);
        view.setBackground(primary ? tappable(ink, shape(color(R.color.app_primary), 0, 26), null) : outlined(26));
        view.setOnClickListener(v -> action.run());
        return view;
    }

    TextView link(CharSequence label, Runnable action) {
        TextView view = text(label, 15, SEMIBOLD, R.color.app_accent);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinHeight(dp(48));
        view.setBackground(tappable(R.color.app_accent, null, shape(0xFFFFFFFF, 0, 12)));
        Ui.asButton(view);
        Feel.press(view);
        view.setOnClickListener(v -> action.run());
        return view;
    }

    ImageButton icon(int drawable, String label, Runnable action) {
        ImageButton view = Ui.icon(context, drawable, label, action);
        view.setImageTintList(new ColorStateList(new int[][]{{-android.R.attr.state_enabled}, {}}, new int[]{faint(R.color.app_line, 0x99), color(R.color.app_ink)}));
        view.setBackground(tappable(R.color.app_ink, null, shape(0xFFFFFFFF, 0, 24)));
        Feel.whilePressed(view, 0.85f, 0, 0);
        return view;
    }

    /** Puts an icon in front of a text, in the text's own color. */
    void lead(TextView view, int drawable, float size) {
        Drawable icon = context.getDrawable(drawable).mutate();
        icon.setTint(view.getCurrentTextColor());
        icon.setBounds(0, 0, dp(size), dp(size));
        view.setCompoundDrawablesRelative(icon, null, null, null);
        view.setCompoundDrawablePadding(dp(6));
    }

    /** A person's initial on their own color. */
    TextView initial(String name, int color, float size) {
        TextView view = text(name.isEmpty() ? "?" : name.substring(0, name.offsetByCodePoints(0, 1)).toUpperCase(), 0, SEMIBOLD, R.color.app_ink);
        view.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, dp(size * 0.55f));
        view.setTextColor(on(color));
        view.setGravity(Gravity.CENTER);
        view.setIncludeFontPadding(false);
        view.setBackground(shape(color, 0, size / 2));
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        view.setWidth(dp(size));
        view.setHeight(dp(size));
        return view;
    }

    /** Dark or white ink, whichever reads better on a color. */
    static int on(int color) { return android.graphics.Color.luminance(color) > 0.2f ? 0xFF181819 : 0xFFFFFFFF; }

    View rule() {
        View line = new View(context);
        line.setBackgroundColor(faint(R.color.app_line, 0x66));
        return line;
    }

    GradientDrawable shape(int fill, int stroke, float radius) { return Ui.shape(context, fill, stroke, radius); }

    RippleDrawable tappable(int ink, Drawable content, Drawable mask) {
        return new RippleDrawable(ColorStateList.valueOf(faint(ink, 0x33)), content, mask);
    }

    RippleDrawable outlined(float radius) {
        return tappable(R.color.app_ink, shape(color(R.color.app_field), color(R.color.app_line), radius), null);
    }

    /** A quiet surface for grouping content. */
    GradientDrawable card() { return shape(color(R.color.app_field), faint(R.color.app_line, 0x55), 20); }

    /** Styles a plain text box, with borders for focus and for errors. */
    void box(EditText view) {
        style(view, 16, REGULAR, R.color.app_ink);
        view.setHintTextColor(color(R.color.app_muted));
        view.setPadding(dp(16), dp(12), dp(16), dp(12));
        view.setMinHeight(dp(52));
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[]{android.R.attr.state_activated}, border(R.color.app_error, 2));
        states.addState(new int[]{android.R.attr.state_focused}, border(R.color.app_accent, 2));
        states.addState(new int[]{}, border(R.color.app_line, 1));
        view.setBackground(states);
    }

    private GradientDrawable border(int stroke, int width) {
        GradientDrawable shape = shape(color(R.color.app_field), 0, 14);
        shape.setStroke(dp(width), color(stroke));
        return shape;
    }
}
