package dev.pushkar.vm;

import java.util.function.IntSupplier;

/**
 * The programs of the lab, written in Java. {@link Listing} shows what the
 * Java compiler makes of them.
 */
public class Programs {

    /** Nearly the same instructions as in the lab: push, push, call, add. */
    static int plusDoubled() {
        return 100 + doubled(5);
    }

    static int doubled(int n) {
        return n + n;
    }

    static int factorial(int n) {
        return n == 0 ? 1 : n * factorial(n - 1);
    }

    /**
     * Nothing is left to do after the call. v3 of the lab needs one frame for
     * this. The JVM opens one for every call.
     */
    static int countdown(int n) {
        return n == 0 ? 0 : countdown(n - 1);
    }

    /** The same countdown, and the last call counts how many are open. */
    static long openCalls(int n) {
        if (n > 0) {
            return openCalls(n - 1);
        }
        return StackWalker.getInstance().walk(frames -> frames
                .filter(frame -> frame.getMethodName().equals("openCalls"))
                .count());
    }

    /**
     * A lambda gets a copy of the variable, as in v1. {@code () -> ++count}
     * would change the copy only, so the compiler refuses it.
     */
    static IntSupplier counterWithACopy() {
        int count = 0;
        return () -> count + 1;
    }

    /** The box from v2, made by hand: the copy is a copy of the reference to it. */
    static IntSupplier counterWithABox() {
        int[] count = {0};
        return () -> ++count[0];
    }
}
