package dev.pushkar.gc;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;

/**
 * The shop from the Rust demo, with Java objects: a catalog that stays, and
 * customers who need a few objects for a moment.
 */
public class Shop {

    private static final int KB = 1024;

    private final List<byte[]> catalog = new ArrayList<>();
    private final List<byte[]> carts = new ArrayList<>();
    private byte[] answer;

    public Shop(int items) {
        for (int i = 0; i < items; i++) {
            catalog.add(new byte[KB]);
        }
    }

    public void serve(int customers) {
        for (int i = 0; i < customers; i++) {
            // Garbage as soon as the next customer comes.
            answer = new byte[KB];
            if (i % 1000 == 0) {
                // The shop is old, the cart is new. The JVM's own write
                // barrier runs here, and you never see it.
                carts.add(answer);
            }
        }
    }

    public int objects() {
        return catalog.size() + carts.size();
    }

    private static class Node {
        Node other;
    }

    /** Two objects that only have each other. Counting arrows would keep both forever. */
    public static boolean aRingIsDeleted() {
        var a = new Node();
        var b = new Node();
        a.other = b;
        b.other = a;
        // A weak reference does not keep its object alive. It only tells whether it is still there.
        var watch = new WeakReference<>(a);
        a = null;
        b = null;
        System.gc();
        return watch.get() == null;
    }
}
