package com.codecollab.app;

import com.codecollab.app.sync.TextDoc;

import java.util.ArrayList;
import java.util.List;

/** Undo history for this person's edits only, kept in step with everyone else's. */
final class UndoLog {
    static final class Entry {
        int at;
        String removed, inserted;
        final long time;

        Entry(int at, String removed, String inserted, long time) {
            this.at = at;
            this.removed = removed;
            this.inserted = inserted;
            this.time = time;
        }

        Entry reversed() { return new Entry(at, inserted, removed, 0); }
    }

    private final List<Entry> undo = new ArrayList<>(), redo = new ArrayList<>();

    boolean canUndo() { return !undo.isEmpty(); }
    boolean canRedo() { return !redo.isEmpty(); }

    void local(int at, String removed, String inserted, long now) {
        redo.clear();
        Entry last = undo.isEmpty() ? null : undo.get(undo.size() - 1);
        if (last != null && now - last.time < 1500 && !inserted.contains("\n") && !removed.contains("\n")) {
            if (removed.isEmpty() && at == last.at + last.inserted.length() && !inserted.isEmpty() && !last.inserted.isEmpty()) {
                undo.set(undo.size() - 1, new Entry(last.at, last.removed, last.inserted + inserted, now));
                return;
            }
            if (inserted.isEmpty() && last.inserted.isEmpty() && at + removed.length() == last.at) {
                undo.set(undo.size() - 1, new Entry(at, removed + last.removed, "", now));
                return;
            }
        }
        undo.add(new Entry(at, removed, inserted, now));
        if (undo.size() > 300) undo.remove(0);
    }

    /** Returns the replacement that undoes the last edit, or null. */
    Entry undo() {
        if (undo.isEmpty()) return null;
        Entry entry = undo.remove(undo.size() - 1);
        redo.add(entry);
        return entry.reversed();
    }

    Entry redo() {
        if (redo.isEmpty()) return null;
        Entry entry = redo.remove(redo.size() - 1);
        undo.add(entry);
        return entry;
    }

    /** Shifts history past someone else's edit, dropping entries whose text they changed. */
    void remote(TextDoc.Change change) {
        redo.clear();
        int at = change.at, end = change.at + change.removed, delta = change.inserted.length() - change.removed;
        for (int i = undo.size() - 1; i >= 0; i--) {
            Entry e = undo.get(i);
            int entryEnd = e.at + e.inserted.length();
            if (end <= e.at) {
                e.at += delta;
            } else if (at >= entryEnd) {
                // Express their edit as it would look with this one undone, for the older entries.
                int shift = e.removed.length() - e.inserted.length();
                at += shift;
                end += shift;
            } else {
                undo.subList(0, i + 1).clear();
                return;
            }
        }
    }
}
