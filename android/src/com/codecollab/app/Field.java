package com.codecollab.app;

import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

/** A labelled text field with room for its own error. */
final class Field extends LinearLayout {
    final EditText input = new EditText(getContext());
    private final TextView error;
    private final boolean linked, labelled;

    /** Call {@link #place} afterwards with the input, or a view that holds it. Without a label, a heading must name it. */
    Field(Look look, String label, String hint, int type, String autofill, View beside) {
        super(look.context);
        setOrientation(VERTICAL);
        linked = beside != null;
        input.setId(View.generateViewId());
        labelled = label != null;
        TextView name = look.text(label, 15, Look.MEDIUM, R.color.app_ink);
        name.setLabelFor(input.getId());
        LinearLayout top = Ui.row(getContext());
        top.addView(name, Ui.fill());
        if (linked) top.addView(beside);
        else top.setMinimumHeight(look.dp(28));
        if (labelled) addView(top);

        input.setHint(hint);
        input.setInputType(type);
        look.box(input);
        if (autofill != null) input.setAutofillHints(autofill);
        input.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable s) { complain(null); }
        });
        error = look.text("", 14, Look.REGULAR, R.color.app_error);
        error.setVisibility(GONE);
        error.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
    }

    Field place(View view) {
        // A link beside the label is 48dp tall to tap, so the field tucks up under it.
        addView(view, Ui.wide(getContext(), linked ? -6 : labelled ? 4 : 0));
        addView(error, Ui.wide(getContext(), 6));
        return this;
    }

    /** Space to leave above the field. */
    int gap() { return linked ? 6 : 16; }

    String value() { return input.getText().toString(); }

    /** Runs the action from the keyboard's own button. */
    void onDone(Runnable action) {
        input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        input.setOnEditorActionListener((v, id, event) -> {
            action.run();
            return true;
        });
    }

    /** Shows what to fix under the field, or clears it. Returns false if there is a problem. */
    boolean complain(String problem) {
        error.setText(problem);
        Ui.show(error, problem != null);
        input.setActivated(problem != null);
        return problem == null;
    }
}
