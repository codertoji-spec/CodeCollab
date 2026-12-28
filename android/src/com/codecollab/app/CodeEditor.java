package com.codecollab.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.Layout;
import android.text.Spanned;
import android.text.TextWatcher;
import android.text.style.ForegroundColorSpan;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.OverScroller;

import com.codecollab.app.sync.TextDoc;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The code editor: line numbers, highlighting, undo, and other people's cursors. */
public final class CodeEditor extends EditText {
    interface Listener {
        void onEdit(int at, int removed, String inserted);
        void onCursor();
    }

    private static final int[] CURSOR_COLORS = {0xFF6366F1, 0xFF10B981, 0xFFF59E0B, 0xFFEF4444, 0xFF06B6D4, 0xFFEC4899, 0xFF8B5CF6, 0xFFF97316};

    private static final long NAMED = 2500;

    private static final class Peer {
        String name;
        int color, at, from, to;
        /** Where the cursor is drawn. It glides to where it belongs. */
        float x = -1, y;
        /** When it last moved. The name shows for a while after that, then makes way for the code. */
        long moved;
    }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Map<String, Peer> peers = new HashMap<>();
    private final Map<String, Integer> peerColors = new HashMap<>();
    private final Look look;
    private final UndoLog history = new UndoLog();
    private final OverScroller scroller;
    private final GestureDetector gestures;
    private final ScaleGestureDetector zoom;
    private final List<Object> colors = new ArrayList<>();
    private final Runnable recolor = this::highlight;
    private Listener listener;
    private String language = "javascript", replaced = "";
    private boolean ready, applying, traveling, readOnly = true, holdScroll;
    private int gutterDigits;
    /** Width of the longest line, or -1 until it has been measured again. */
    private float widest = -1;

    public CodeEditor(Context context) {
        super(context);
        look = new Look(context);
        scroller = new OverScroller(context);
        setBackground(null);
        setTextColor(look.color(R.color.app_ink));
        setGravity(Gravity.TOP | Gravity.START);
        // "Visible password" stops keyboards from autocorrecting code.
        setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        setImeOptions(EditorInfo.IME_FLAG_NO_FULLSCREEN | EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_ACTION_NONE);
        setTypeface(Typeface.MONOSPACE);
        setTextSize(14);
        setHorizontallyScrolling(true);
        setSaveEnabled(false);
        setImportantForAutofill(IMPORTANT_FOR_AUTOFILL_NO);
        setContentDescription("Code editor");
        setFilters(new InputFilter[]{this::filter});
        addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
                replaced = s.subSequence(start, start + count).toString();
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                changed(start, replaced, s.subSequence(start, start + count).toString());
            }

            @Override
            public void afterTextChanged(Editable s) {}
        });
        gestures = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                scroller.forceFinished(true);
                return true;
            }

            @Override
            public boolean onFling(MotionEvent a, MotionEvent b, float vx, float vy) {
                if (hasSelection()) return false;
                boolean sideways = Math.abs(vx) > Math.abs(vy);
                scroller.fling(getScrollX(), getScrollY(), sideways ? -(int) vx : 0, sideways ? 0 : -(int) vy, 0, maxScrollX(), 0, maxScrollY());
                postOnAnimation(CodeEditor.this::flingStep);
                return true;
            }
        });
        zoom = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public boolean onScale(ScaleGestureDetector d) {
                float scale = getResources().getDisplayMetrics().scaledDensity;
                float size = Math.max(9, Math.min(28, getTextSize() / scale * d.getScaleFactor()));
                setTextSize(size);
                gutterDigits = 0;
                widest = -1;
                updateGutter();
                return true;
            }
        });
        ready = true;
        updateGutter();
    }

    void setListener(Listener listener) { this.listener = listener; }

    void setReadOnly(boolean value) {
        readOnly = value;
        setShowSoftInputOnFocus(!value);
        setCursorVisible(!value);
    }

    void setLanguage(String value) {
        language = value;
        scheduleColors(0);
    }

    // ── Editing ──────────────────────────────────────────────────────────────

    private CharSequence filter(CharSequence source, int start, int end, Spanned dest, int from, int to) {
        if (applying) return null;
        if (readOnly) return dest.subSequence(from, to);
        // Drop pasted styling, and keep the indentation of the line being split.
        String text = source.subSequence(start, end).toString();
        if (!text.equals("\n") || traveling) return source instanceof Spanned && text.length() > 1 && !isComposing(source) ? text : null;
        int line = from;
        while (line > 0 && dest.charAt(line - 1) != '\n') line--;
        int indent = line;
        while (indent < from && (dest.charAt(indent) == ' ' || dest.charAt(indent) == '\t')) indent++;
        int last = from - 1;
        while (last >= line && dest.charAt(last) == ' ') last--;
        boolean opens = last >= line && ("{([".indexOf(dest.charAt(last)) >= 0 || (language.equals("python") && dest.charAt(last) == ':'));
        return "\n" + dest.subSequence(line, indent) + (opens ? "    " : "");
    }

    private static boolean isComposing(CharSequence source) {
        for (Object span : ((Spanned) source).getSpans(0, source.length(), Object.class)) {
            if ((((Spanned) source).getSpanFlags(span) & Spanned.SPAN_COMPOSING) != 0) return true;
        }
        return false;
    }

    private void changed(int at, String removed, String inserted) {
        // Keyboards often replace a whole word to add one letter, so send only the difference.
        int max = Math.min(removed.length(), inserted.length()), head = 0, tail = 0;
        while (head < max && removed.charAt(head) == inserted.charAt(head)) head++;
        if (head > 0 && Character.isHighSurrogate(removed.charAt(head - 1))) head--;
        while (tail < max - head && removed.charAt(removed.length() - 1 - tail) == inserted.charAt(inserted.length() - 1 - tail)) tail++;
        if (tail > 0 && Character.isLowSurrogate(removed.charAt(removed.length() - tail))) tail--;
        at += head;
        removed = removed.substring(head, removed.length() - tail);
        inserted = inserted.substring(head, inserted.length() - tail);
        if (removed.isEmpty() && inserted.isEmpty()) return;
        widest = -1;

        for (Peer peer : peers.values()) {
            peer.at = shift(peer.at, at, removed.length(), inserted.length());
            peer.from = shift(peer.from, at, removed.length(), inserted.length());
            peer.to = shift(peer.to, at, removed.length(), inserted.length());
        }
        updateGutter();
        scheduleColors(120);
        if (applying) return;
        if (!traveling) history.local(at, removed, inserted, SystemClock.uptimeMillis());
        if (listener != null) listener.onEdit(at, removed.length(), inserted);
    }

    private static int shift(int position, int at, int removed, int inserted) {
        if (position <= at) return position;
        return position >= at + removed ? position + inserted - removed : at;
    }

    /** Shows edits made by other people without moving this person's view. */
    void applyRemote(List<TextDoc.Change> changes) {
        applying = true;
        holdScroll = true;
        int start = Math.max(0, getSelectionStart()), end = Math.max(0, getSelectionEnd());
        for (TextDoc.Change c : changes) {
            getText().replace(c.at, c.at + c.removed, c.inserted);
            history.remote(c);
            start = shift(start, c.at, c.removed, c.inserted.length());
            end = shift(end, c.at, c.removed, c.inserted.length());
        }
        if (start != getSelectionStart() || end != getSelectionEnd()) setSelection(start, end);
        applying = false;
        postOnAnimation(() -> postOnAnimation(() -> holdScroll = false));
    }

    /** Inserts at the cursor, replacing any selection. */
    void type(String text) {
        int start = Math.max(0, getSelectionStart()), end = Math.max(0, getSelectionEnd());
        getText().replace(Math.min(start, end), Math.max(start, end), text);
    }

    /** Moves the cursor one character left (-1) or right (1). */
    void move(int direction) {
        int at = Math.max(0, getSelectionEnd());
        if (direction < 0 ? at > 0 : at < length()) setSelection(Character.offsetByCodePoints(getText(), at, direction));
    }

    /** Moves the cursor one line up (-1) or down (1), keeping its column. */
    void moveLine(int direction) {
        int[] at = lineAndColumn(Math.max(0, getSelectionEnd()));
        if (at[0] + direction < 1) setSelection(0);
        else setSelection(at[0] + direction > getLineCount() ? length() : indexOf(at[0] + direction, at[1]));
    }

    void replaceAll(String code) {
        getText().replace(0, length(), code);
        setSelection(0);
    }

    boolean canUndo() { return !readOnly && history.canUndo(); }
    boolean canRedo() { return !readOnly && history.canRedo(); }
    void undo() { if (canUndo()) travel(history.undo()); }
    void redo() { if (canRedo()) travel(history.redo()); }

    private void travel(UndoLog.Entry entry) {
        traveling = true;
        getText().replace(entry.at, entry.at + entry.removed.length(), entry.inserted);
        traveling = false;
        setSelection(entry.at + entry.inserted.length());
    }

    @Override
    public boolean onTextContextMenuItem(int id) {
        // The built-in undo would also revert other people's edits.
        if (id == android.R.id.undo) {
            undo();
            return true;
        }
        if (id == android.R.id.redo) {
            redo();
            return true;
        }
        return super.onTextContextMenuItem(id == android.R.id.paste ? android.R.id.pasteAsPlainText : id);
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (code == KeyEvent.KEYCODE_TAB && !event.isShiftPressed() && !readOnly) {
            type("    ");
            return true;
        }
        return super.onKeyDown(code, event);
    }

    @Override
    protected void onSelectionChanged(int start, int end) {
        super.onSelectionChanged(start, end);
        if (!ready) return;
        invalidate();
        if (listener != null && !applying) listener.onCursor();
    }

    // ── Positions ────────────────────────────────────────────────────────────

    /** Converts a 1-based line and column to an index, clamped to the text. */
    int indexOf(int line, int column) {
        CharSequence s = getText();
        int i = 0;
        for (; line > 1 && i < s.length(); i++) if (s.charAt(i) == '\n') line--;
        int end = i;
        while (end < s.length() && s.charAt(end) != '\n') end++;
        return Math.min(end, i + Math.max(0, column - 1));
    }

    int[] lineAndColumn(int index) {
        CharSequence s = getText();
        int line = 1, start = 0;
        for (int i = 0; i < index && i < s.length(); i++) {
            if (s.charAt(i) == '\n') {
                line++;
                start = i + 1;
            }
        }
        return new int[]{line, index - start + 1};
    }

    /** Everyone keeps one color for the cursor, the list of people and the chat. */
    int colorOf(String id) { return peerColors.computeIfAbsent(id, x -> CURSOR_COLORS[peerColors.size() % CURSOR_COLORS.length]); }

    /** Goes to where someone else is working. Returns false if that isn't known yet. */
    boolean goToPeer(String id) {
        Peer peer = peers.get(id);
        if (peer != null) goTo(peer.at);
        return peer != null;
    }

    void setPeer(String id, String name, int at, int from, int to) {
        Peer peer = peers.get(id);
        if (peer == null) {
            peer = new Peer();
            peer.color = colorOf(id);
            peers.put(id, peer);
        }
        peer.name = name;
        if (peer.at != at || peer.moved == 0) {
            peer.moved = SystemClock.uptimeMillis();
            postInvalidateDelayed(NAMED + 20);
        }
        peer.at = at;
        peer.from = Math.min(from, to);
        peer.to = Math.max(from, to);
        invalidate();
    }

    void removePeer(String id) {
        peers.remove(id);
        invalidate();
    }

    void clearPeers() {
        peers.clear();
        invalidate();
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    private void updateGutter() {
        int digits = Math.max(2, String.valueOf(Math.max(1, getLineCount())).length());
        if (digits == gutterDigits) return;
        gutterDigits = digits;
        paint.setTypeface(Typeface.MONOSPACE);
        paint.setTextSize(getTextSize() * 0.85f);
        int pad = Ui.dp(getContext(), 8);
        setPadding((int) (paint.measureText("0") * digits) + pad * 3, pad, pad * 2, pad * 6);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        Layout layout = getLayout();
        if (layout == null) {
            super.onDraw(canvas);
            return;
        }
        int top = getExtendedPaddingTop(), left = getCompoundPaddingLeft(), x = getScrollX(), y = getScrollY();
        int first = layout.getLineForVertical(Math.max(0, y - top)), last = layout.getLineForVertical(y + getHeight() - top);
        int current = isFocused() && !readOnly ? layout.getLineForOffset(Math.max(0, getSelectionStart())) : -1;
        float dp = Ui.dp(getContext(), 1);

        if (current >= 0) {
            paint.setColor(look.color(R.color.app_ink) & 0x00FFFFFF | 0x12000000);
            canvas.drawRect(x, top + layout.getLineTop(current), x + getWidth(), top + layout.getLineBottom(current), paint);
        }
        canvas.save();
        canvas.clipRect(x + left - dp * 2, y, x + getWidth(), y + getHeight());
        for (Peer peer : peers.values()) {
            int from = Math.min(peer.from, length()), to = Math.min(peer.to, length());
            if (from == to) continue;
            paint.setColor(peer.color & 0x00FFFFFF | 0x40000000);
            for (int line = Math.max(first, layout.getLineForOffset(from)); line <= Math.min(last, layout.getLineForOffset(to)); line++) {
                float a = line == layout.getLineForOffset(from) ? layout.getPrimaryHorizontal(from) : 0;
                float b = line == layout.getLineForOffset(to) ? layout.getPrimaryHorizontal(to) : layout.getLineRight(line) + dp * 6;
                canvas.drawRect(left + a, top + layout.getLineTop(line), left + b, top + layout.getLineBottom(line), paint);
            }
        }
        canvas.restore();

        super.onDraw(canvas);

        canvas.save();
        canvas.clipRect(x + left - dp * 2, y, x + getWidth(), y + getHeight());
        paint.setTypeface(Typeface.DEFAULT);
        paint.setTextSize(getTextSize() * 0.7f);
        boolean gliding = false;
        for (Peer peer : peers.values()) {
            int at = Math.min(peer.at, length()), line = layout.getLineForOffset(at);
            if (line < first - 1 || line > last + 1) continue;
            float toX = left + layout.getPrimaryHorizontal(at), toY = top + layout.getLineTop(line);
            if (peer.x < 0 || !android.animation.ValueAnimator.areAnimatorsEnabled()) {
                peer.x = toX;
                peer.y = toY;
            }
            peer.x += (toX - peer.x) * 0.3f;
            peer.y += (toY - peer.y) * 0.3f;
            if (Math.abs(toX - peer.x) + Math.abs(toY - peer.y) > 0.5f) gliding = true;
            else {
                peer.x = toX;
                peer.y = toY;
            }
            float cx = peer.x, lineTop = peer.y, lineBottom = lineTop + layout.getLineBottom(line) - layout.getLineTop(line);
            paint.setColor(peer.color);
            canvas.drawRect(cx - dp, lineTop, cx + dp, lineBottom, paint);
            if (SystemClock.uptimeMillis() - peer.moved > NAMED) {
                canvas.drawCircle(cx, lineTop, dp * 3.5f, paint);
                continue;
            }
            float height = paint.getTextSize() + dp * 4, tagTop = line == 0 ? lineBottom : lineTop - height;
            canvas.drawRoundRect(cx - dp, tagTop, cx + paint.measureText(peer.name) + dp * 8, tagTop + height, dp * 3, dp * 3, paint);
            paint.setColor(Look.on(peer.color));
            canvas.drawText(peer.name, cx + dp * 4, tagTop + height - dp * 4, paint);
        }
        canvas.restore();
        if (gliding) postInvalidateOnAnimation();

        paint.setTypeface(Typeface.MONOSPACE);
        paint.setTextSize(getTextSize() * 0.85f);
        paint.setTextAlign(Paint.Align.RIGHT);
        for (int line = first; line <= last; line++) {
            paint.setColor(look.color(line == current ? R.color.app_accent : R.color.app_line));
            canvas.drawText(String.valueOf(line + 1), x + left - dp * 12, top + layout.getLineBaseline(line), paint);
        }
        paint.setTextAlign(Paint.Align.LEFT);
    }

    // ── Highlighting ─────────────────────────────────────────────────────────

    private void scheduleColors(long delay) {
        if (!ready) return;
        removeCallbacks(recolor);
        postDelayed(recolor, delay);
    }

    /** Colors the lines near the screen; spans on the whole file would slow down typing. */
    private void highlight() {
        Layout layout = getLayout();
        Editable text = getText();
        for (Object span : colors) text.removeSpan(span);
        colors.clear();
        if (layout == null) {
            scheduleColors(100);
            return;
        }
        int from = layout.getLineStart(Math.max(0, layout.getLineForVertical(getScrollY()) - 30));
        int to = layout.getLineEnd(Math.min(layout.getLineCount() - 1, layout.getLineForVertical(getScrollY() + getHeight()) + 30));
        for (Highlighter.Token token : Highlighter.scan(text.toString(), language)) {
            if (token.end <= from) continue;
            if (token.start >= to) break;
            Object span = new ForegroundColorSpan(look.color(token.color));
            text.setSpan(span, token.start, token.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            colors.add(span);
        }
    }

    @Override
    protected void onScrollChanged(int x, int y, int oldX, int oldY) {
        super.onScrollChanged(x, y, oldX, oldY);
        if (y != oldY) scheduleColors(60);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        scheduleColors(60);
    }

    // ── Touch and scrolling ──────────────────────────────────────────────────

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        zoom.onTouchEvent(event);
        if (event.getPointerCount() > 1) {
            // Tell the text view to forget the first finger so zooming doesn't also scroll or select.
            MotionEvent cancel = MotionEvent.obtain(event);
            cancel.setAction(MotionEvent.ACTION_CANCEL);
            super.onTouchEvent(cancel);
            cancel.recycle();
            return true;
        }
        gestures.onTouchEvent(event);
        return super.onTouchEvent(event);
    }

    private int maxScrollY() {
        Layout layout = getLayout();
        return layout == null ? 0 : Math.max(0, layout.getHeight() + getExtendedPaddingTop() + getExtendedPaddingBottom() - getHeight());
    }

    private int maxScrollX() {
        Layout layout = getLayout();
        if (layout == null) return 0;
        float widest = 0;
        int last = layout.getLineForVertical(getScrollY() + getHeight());
        for (int i = layout.getLineForVertical(getScrollY()); i <= last; i++) widest = Math.max(widest, layout.getLineRight(i));
        return Math.max(0, (int) widest + getCompoundPaddingLeft() + getCompoundPaddingRight() - getWidth());
    }

    /** How far the longest line in the file reaches past the right edge. */
    int sideways() {
        Layout layout = getLayout();
        if (layout == null) return 0;
        if (widest < 0) {
            widest = 0;
            for (int i = 0; i < layout.getLineCount(); i++) widest = Math.max(widest, layout.getLineRight(i));
        }
        return Math.max(0, (int) widest + getCompoundPaddingLeft() + getCompoundPaddingRight() - getWidth());
    }

    void slideTo(int x) {
        scroller.forceFinished(true);
        scrollTo(x, getScrollY());
    }

    private void flingStep() {
        if (!scroller.computeScrollOffset()) return;
        scrollTo(scroller.getCurrX(), scroller.getCurrY());
        postOnAnimation(this::flingStep);
    }

    @Override
    public boolean bringPointIntoView(int offset) { return !holdScroll && super.bringPointIntoView(offset); }

    /** Selects a line and scrolls it into view. */
    void goTo(int index) {
        requestFocus();
        setSelection(Math.min(index, length()));
        post(() -> bringPointIntoView(getSelectionStart()));
    }
}
