package com.codecollab.app.sync;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A plain-text Yjs document: reads and writes Yjs v1 updates, so edits merge with the web editor.
 * Supports only what a CodeCollab room stores: text in root types, without formatting.
 * Not thread safe.
 */
public final class TextDoc {
    /** One replacement in the visible text. Apply a list of these in order. */
    public static final class Change {
        public final int at, removed;
        public final String inserted;

        Change(int at, int removed, String inserted) {
            this.at = at;
            this.removed = removed;
            this.inserted = inserted;
        }
    }

    private static final class Id {
        final long client;
        final int clock;

        Id(long client, int clock) {
            this.client = client;
            this.clock = clock;
        }

        static boolean same(Id a, Id b) {
            return a == b || (a != null && b != null && a.client == b.client && a.clock == b.clock);
        }
    }

    private static final class Root {
        Item start;
    }

    private static final class Item {
        final long client;
        int clock, length;
        Item left, right;
        Id origin, rightOrigin;
        /** Null once deleted. */
        String text;
        Root parent;
        String rootName;
        /** Garbage-collected or skipped range with no place in the text. */
        boolean gc, skip;

        Item(long client, int clock, int length) {
            this.client = client;
            this.clock = clock;
            this.length = length;
        }

        boolean deleted() { return text == null; }
        int end() { return clock + length; }
        Id lastId() { return new Id(client, end() - 1); }
    }

    private static final class Range {
        final long client;
        final int clock, length;

        Range(long client, int clock, int length) {
            this.client = client;
            this.clock = clock;
            this.length = length;
        }
    }

    private final String name;
    private final long self;
    private final Map<String, Root> roots = new HashMap<>();
    private final Map<Long, ArrayList<Item>> store = new HashMap<>();
    private List<Item> waitingItems = new ArrayList<>();
    private List<Range> waitingDeletes = new ArrayList<>();
    // Items touched by the update being applied; splits keep both halves in the same sets.
    private final Set<Item> added = new HashSet<>(), removed = new HashSet<>();
    // Items whose characters changed because an emoji was cut in half.
    private final Set<Item> rewritten = new HashSet<>();

    public TextDoc(String name) {
        this(name, 1 + (new SecureRandom().nextInt() & 0xffffffffL));
    }

    TextDoc(String name, long clientId) {
        this.name = name;
        this.self = clientId;
        roots.put(name, new Root());
    }

    /** True if nothing was ever written, unlike a document whose text was cleared. */
    public boolean isNew() { return store.isEmpty(); }

    public String toString() {
        StringBuilder out = new StringBuilder();
        for (Item i = roots.get(name).start; i != null; i = i.right) if (!i.deleted()) out.append(i.text);
        return out.toString();
    }

    // ── Local edits ──────────────────────────────────────────────────────────

    /** Replaces text and returns the update to send to other clients. */
    public byte[] replace(int at, int remove, String insert) {
        insert = replaceLoneSurrogates(insert);
        Root root = roots.get(name);
        Item left = null, right = root.start;
        for (int count = at; count > 0; ) {
            if (right == null) throw new IndexOutOfBoundsException("Edit outside the text");
            if (!right.deleted()) {
                if (count < right.length) split(right, count);
                count -= right.length;
            }
            left = right;
            right = right.right;
        }

        List<Range> deletes = new ArrayList<>();
        Item next = right;
        for (int count = remove; count > 0; next = next.right) {
            if (next == null) throw new IndexOutOfBoundsException("Edit outside the text");
            if (next.deleted()) continue;
            if (count < next.length) split(next, count);
            count -= next.length;
            next.text = null;
            deletes.add(new Range(next.client, next.clock, next.length));
        }

        Wire.Writer out = new Wire.Writer();
        if (insert.isEmpty()) {
            out.uint(0);
        } else {
            Item item = new Item(self, state(self), insert.length());
            item.text = insert;
            item.parent = root;
            item.left = left;
            item.right = right;
            item.origin = left == null ? null : left.lastId();
            item.rightOrigin = right == null ? null : new Id(right.client, right.clock);
            if (left == null) root.start = item; else left.right = item;
            if (right != null) right.left = item;
            items(self).add(item);
            out.uint(1);
            out.uint(1);
            out.uint(self);
            out.uint(item.clock);
            write(out, item);
        }
        writeDeletes(out, deletes);
        return out.bytes();
    }

    private void write(Wire.Writer out, Item item) {
        out.u8(4 | (item.origin != null ? 0x80 : 0) | (item.rightOrigin != null ? 0x40 : 0));
        if (item.origin != null) {
            out.uint(item.origin.client);
            out.uint(item.origin.clock);
        }
        if (item.rightOrigin != null) {
            out.uint(item.rightOrigin.client);
            out.uint(item.rightOrigin.clock);
        }
        if (item.origin == null && item.rightOrigin == null) {
            out.uint(1);
            out.string(name);
        }
        out.string(item.text);
    }

    private static void writeDeletes(Wire.Writer out, List<Range> deletes) {
        Map<Long, List<Range>> byClient = new HashMap<>();
        for (Range r : deletes) byClient.computeIfAbsent(r.client, k -> new ArrayList<>()).add(r);
        out.uint(byClient.size());
        for (Map.Entry<Long, List<Range>> entry : byClient.entrySet()) {
            entry.getValue().sort((a, b) -> Integer.compare(a.clock, b.clock));
            out.uint(entry.getKey());
            out.uint(entry.getValue().size());
            for (Range r : entry.getValue()) {
                out.uint(r.clock);
                out.uint(r.length);
            }
        }
    }

    // ── Remote updates ───────────────────────────────────────────────────────

    /** Merges an update and returns how the visible text changed. */
    public List<Change> apply(byte[] update) {
        // Read everything first so a malformed update changes nothing.
        Wire.Reader in = new Wire.Reader(update);
        List<Item> items = new ArrayList<>();
        for (int clients = in.int32(); clients > 0; clients--) {
            int count = in.int32();
            long client = in.uint();
            int clock = in.int32();
            for (; count > 0; count--) {
                Item item = read(in, client, clock);
                if (item.length <= 0) throw new IllegalArgumentException("Empty item");
                clock = Math.addExact(clock, item.length);
                if (!item.skip) items.add(item);
            }
        }
        List<Range> deletes = new ArrayList<>();
        for (int clients = in.int32(); clients > 0; clients--) {
            long client = in.uint();
            for (int count = in.int32(); count > 0; count--) deletes.add(new Range(client, in.int32(), in.int32()));
        }

        added.clear();
        removed.clear();
        rewritten.clear();
        items.addAll(waitingItems);
        // Items can depend on others later in the list, so repeat until nothing more fits.
        for (boolean progress = true; progress && !items.isEmpty(); ) {
            progress = false;
            List<Item> blocked = new ArrayList<>();
            for (Item item : items) {
                int known = state(item.client);
                if (item.end() <= known) continue;
                if (item.clock > known || missing(item.origin) || missing(item.rightOrigin)) {
                    blocked.add(item);
                } else {
                    integrate(item, known - item.clock);
                    progress = true;
                }
            }
            items = blocked;
        }
        waitingItems = items;

        deletes.addAll(waitingDeletes);
        waitingDeletes = new ArrayList<>();
        for (Range range : deletes) delete(range);
        List<Change> changes = changes();
        added.clear();
        removed.clear();
        rewritten.clear();
        return changes;
    }

    private Item read(Wire.Reader in, long client, int clock) {
        int info = in.u8(), kind = info & 31;
        if (kind == 0 || kind == 10) {
            Item item = new Item(client, clock, in.int32());
            item.gc = kind == 0;
            item.skip = kind == 10;
            return item;
        }
        Id origin = (info & 0x80) != 0 ? new Id(in.uint(), in.int32()) : null;
        Id rightOrigin = (info & 0x40) != 0 ? new Id(in.uint(), in.int32()) : null;
        String rootName = null;
        if (origin == null && rightOrigin == null) {
            if (in.uint() != 1) throw new IllegalArgumentException("Unsupported nested content");
            rootName = in.string();
            if ((info & 0x20) != 0) throw new IllegalArgumentException("Unsupported map content");
        }
        String text = null;
        int length;
        if (kind == 1) length = in.int32();
        else if (kind == 4) length = (text = in.string()).length();
        else throw new IllegalArgumentException("Unsupported content type " + kind);
        Item item = new Item(client, clock, length);
        item.origin = origin;
        item.rightOrigin = rightOrigin;
        item.rootName = rootName;
        item.text = text;
        return item;
    }

    private boolean missing(Id id) { return id != null && id.clock >= state(id.client); }

    /** Places an item in the text using the same conflict rules as Yjs. */
    private void integrate(Item item, int offset) {
        if (item.gc) {
            item.clock += offset;
            item.length -= offset;
            items(item.client).add(item);
            return;
        }
        if (offset > 0) {
            item.clock += offset;
            item.length -= offset;
            item.origin = new Id(item.client, item.clock - 1);
            if (item.text != null) item.text = tail(item.text, offset);
        }
        if (item.origin != null) {
            item.left = endingAt(item.origin);
            item.origin = item.left.lastId();
        }
        if (item.rightOrigin != null) {
            item.right = startingAt(item.rightOrigin);
            item.rightOrigin = new Id(item.right.client, item.right.clock);
        }
        if ((item.left != null && item.left.gc) || (item.right != null && item.right.gc)) {
            Item gc = new Item(item.client, item.clock, item.length);
            gc.gc = true;
            items(item.client).add(gc);
            return;
        }
        if (item.left != null) item.parent = item.left.parent;
        else if (item.right != null) item.parent = item.right.parent;
        else item.parent = roots.computeIfAbsent(item.rootName, k -> new Root());

        if (item.left == null ? item.right == null || item.right.left != null : item.left.right != item.right) {
            Item left = item.left;
            Item other = left != null ? left.right : item.parent.start;
            Set<Item> conflicting = new HashSet<>(), beforeOrigin = new HashSet<>();
            while (other != null && other != item.right) {
                beforeOrigin.add(other);
                conflicting.add(other);
                if (Id.same(item.origin, other.origin)) {
                    if (other.client < item.client) {
                        left = other;
                        conflicting.clear();
                    } else if (Id.same(item.rightOrigin, other.rightOrigin)) {
                        break;
                    }
                } else if (other.origin != null && beforeOrigin.contains(find(other.origin))) {
                    if (!conflicting.contains(find(other.origin))) {
                        left = other;
                        conflicting.clear();
                    }
                } else {
                    break;
                }
                other = other.right;
            }
            item.left = left;
        }
        if (item.left != null) {
            item.right = item.left.right;
            item.left.right = item;
        } else {
            item.right = item.parent.start;
            item.parent.start = item;
        }
        if (item.right != null) item.right.left = item;
        items(item.client).add(item);
        added.add(item);
    }

    private void delete(Range range) {
        int known = state(range.client), end = Math.addExact(range.clock, range.length);
        if (end > known) {
            int from = Math.max(known, range.clock);
            waitingDeletes.add(new Range(range.client, from, end - from));
            end = known;
        }
        for (int clock = range.clock; clock < end; ) {
            Item item = find(new Id(range.client, clock));
            if (!item.deleted()) {
                if (item.clock < clock) item = split(item, clock - item.clock);
                if (item.end() > end) split(item, end - item.clock);
                item.text = null;
                removed.add(item);
            }
            clock = item.end();
        }
    }

    private List<Change> changes() {
        List<Change> out = new ArrayList<>();
        int at = 0, gone = 0;
        StringBuilder text = new StringBuilder();
        for (Item i = roots.get(name).start; ; i = i.right) {
            boolean insert = i != null && !i.deleted() && added.contains(i);
            boolean remove = i != null && removed.contains(i) && !added.contains(i);
            if (insert) {
                text.append(i.text);
            } else if (remove) {
                gone += i.length;
            } else if (i != null && !i.deleted() && rewritten.contains(i)) {
                gone += i.length;
                text.append(i.text);
            } else if (i == null || !i.deleted()) {
                if (gone > 0 || text.length() > 0) {
                    out.add(new Change(at, gone, text.toString()));
                    at += text.length();
                    gone = 0;
                    text.setLength(0);
                }
                if (i == null) return out;
                at += i.length;
            }
        }
    }

    // ── Item store ───────────────────────────────────────────────────────────

    private ArrayList<Item> items(long client) { return store.computeIfAbsent(client, k -> new ArrayList<>()); }

    private int state(long client) {
        ArrayList<Item> list = store.get(client);
        return list == null || list.isEmpty() ? 0 : list.get(list.size() - 1).end();
    }

    private int indexOf(ArrayList<Item> list, int clock) {
        int low = 0, high = list.size() - 1;
        while (low <= high) {
            int mid = (low + high) >>> 1;
            Item item = list.get(mid);
            if (clock < item.clock) high = mid - 1;
            else if (clock >= item.end()) low = mid + 1;
            else return mid;
        }
        throw new IllegalArgumentException("Unknown item");
    }

    private Item find(Id id) {
        ArrayList<Item> list = items(id.client);
        return list.get(indexOf(list, id.clock));
    }

    private Item endingAt(Id id) {
        Item item = find(id);
        if (!item.gc && id.clock != item.end() - 1) split(item, id.clock - item.clock + 1);
        return item;
    }

    private Item startingAt(Id id) {
        Item item = find(id);
        return !item.gc && item.clock < id.clock ? split(item, id.clock - item.clock) : item;
    }

    /** Cuts an item in two and returns the right half. */
    private Item split(Item item, int at) {
        Item right = new Item(item.client, item.clock + at, item.length - at);
        right.origin = new Id(item.client, right.clock - 1);
        right.rightOrigin = item.rightOrigin;
        right.parent = item.parent;
        right.left = item;
        right.right = item.right;
        if (item.text != null) {
            if (cutsPair(item.text, at)) rewritten.add(item);
            right.text = tail(item.text, at);
            item.text = head(item.text, at);
        }
        item.length = at;
        if (right.right != null) right.right.left = right;
        item.right = right;
        ArrayList<Item> list = items(item.client);
        list.add(indexOf(list, item.clock) + 1, right);
        if (added.contains(item)) added.add(right);
        if (removed.contains(item)) removed.add(right);
        if (rewritten.contains(item)) rewritten.add(right);
        return right;
    }

    // Yjs replaces both halves of a surrogate pair that gets cut.
    private static String head(String text, int at) {
        return cutsPair(text, at) ? text.substring(0, at - 1) + '\uFFFD' : text.substring(0, at);
    }

    private static String tail(String text, int at) {
        return cutsPair(text, at) ? '\uFFFD' + text.substring(at + 1) : text.substring(at);
    }

    private static boolean cutsPair(String text, int at) {
        return at > 0 && at < text.length() && Character.isHighSurrogate(text.charAt(at - 1));
    }

    private static String replaceLoneSurrogates(String text) {
        StringBuilder fixed = null;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (!Character.isSurrogate(c)) continue;
            if (Character.isHighSurrogate(c) && i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                i++;
                continue;
            }
            if (fixed == null) fixed = new StringBuilder(text);
            fixed.setCharAt(i, '\uFFFD');
        }
        return fixed == null ? text : fixed.toString();
    }

    // ── Positions that survive edits (used by chat code links) ───────────────

    public byte[] encodePosition(int index) {
        Wire.Writer out = new Wire.Writer();
        Item item = roots.get(name).start;
        for (; item != null; item = item.right) {
            if (item.deleted()) continue;
            if (index < item.length) break;
            index -= item.length;
        }
        if (item != null) {
            out.uint(0);
            out.uint(item.client);
            out.uint(item.clock + index);
        } else {
            out.uint(1);
            out.string(name);
        }
        out.u8(0);
        return out.bytes();
    }

    /** Returns the current index of an encoded position, or -1 if it isn't in this text. */
    public int decodePosition(byte[] position) {
        try {
            Wire.Reader in = new Wire.Reader(position);
            long kind = in.uint();
            if (kind == 1) return in.string().equals(name) ? toString().length() : -1;
            if (kind != 0) return -1;
            Id id = new Id(in.uint(), in.int32());
            if (missing(id)) return -1;
            Item item = find(id);
            if (item.gc || item.parent != roots.get(name)) return -1;
            int index = item.deleted() ? 0 : id.clock - item.clock;
            for (Item i = item.left; i != null; i = i.left) if (!i.deleted()) index += i.length;
            return index;
        } catch (IllegalArgumentException e) {
            return -1;
        }
    }
}
