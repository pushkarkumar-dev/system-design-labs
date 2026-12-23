package com.labs.iomodel;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** The lab's protocol: a request ends with an empty line. "big" asks for 4 MiB, everything else gets "hello". */
public final class Talk {
    public static final int BIG = 4 << 20;
    private final StringBuilder head = new StringBuilder();
    private boolean newline;
    private boolean done;

    /** takes the next part of the request, and says whether the empty line has come */
    public boolean hear(byte[] part, int length) {
        for (int i = 0; i < length; i++) {
            char c = (char) part[i];
            if (head.length() < 3) head.append(c);
            if (c == '\n') {
                done |= newline;
                newline = true;
            } else if (c != '\r') {
                newline = false;
            }
        }
        return done;
    }

    public byte[] answer() {
        if (!head.toString().equals("big")) return "hello\n".getBytes(StandardCharsets.US_ASCII);
        byte[] big = new byte[BIG];
        Arrays.fill(big, (byte) 'x');
        return big;
    }
}
