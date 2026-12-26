package com.codecollab.app.sync;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

/** The lib0 binary encoding used by Yjs. */
final class Wire {
    private Wire() {}

    static final class Writer {
        private final ByteArrayOutputStream out = new ByteArrayOutputStream();

        void u8(int value) { out.write(value); }

        void uint(long value) {
            while (value > 127) {
                out.write((int) (value & 127) | 128);
                value >>>= 7;
            }
            out.write((int) value);
        }

        void string(String value) {
            byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
            uint(bytes.length);
            out.write(bytes, 0, bytes.length);
        }

        byte[] bytes() { return out.toByteArray(); }
    }

    static final class Reader {
        private final byte[] data;
        private int at;

        Reader(byte[] data) { this.data = data; }

        boolean hasMore() { return at < data.length; }

        int u8() {
            if (at >= data.length) throw new IllegalArgumentException("Truncated update");
            return data[at++] & 255;
        }

        long uint() {
            long value = 0;
            for (int shift = 0; shift < 63; shift += 7) {
                int b = u8();
                value |= (long) (b & 127) << shift;
                if (b < 128) return value;
            }
            throw new IllegalArgumentException("Number out of range");
        }

        int int32() {
            long value = uint();
            if (value > Integer.MAX_VALUE) throw new IllegalArgumentException("Number out of range");
            return (int) value;
        }

        String string() {
            int length = int32();
            if (length > data.length - at) throw new IllegalArgumentException("Truncated update");
            String value = new String(data, at, length, StandardCharsets.UTF_8);
            at += length;
            return value;
        }
    }
}
