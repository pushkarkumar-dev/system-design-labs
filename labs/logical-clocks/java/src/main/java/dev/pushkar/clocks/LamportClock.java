package dev.pushkar.clocks;

/**
 * One number that counts events, as in {@code pkg/v1} of the Go code.
 *
 * <p>When A is a reason for B, A has the smaller number. A smaller number does
 * not mean that A was a reason for B.
 */
public class LamportClock {

    private long counter;

    /** Something happens here. */
    public synchronized long tick() {
        return ++counter;
    }

    /** A message leaves: the number travels with it. */
    public synchronized long send() {
        return ++counter;
    }

    /** A message arrives. The number here gets higher than the one of the message. */
    public synchronized void receive(long ts) {
        counter = Math.max(counter, ts) + 1;
    }

    public synchronized long value() {
        return counter;
    }
}
