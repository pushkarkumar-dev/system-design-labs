package dev.pushkar.clocks;

import java.util.function.LongSupplier;

/**
 * The time of day and a small counter, as in {@code pkg/v3} of the Go code.
 *
 * <p>A stamp follows the clock on the wall, but it is never smaller than one
 * that is known here already. So an answer has a higher stamp than its question,
 * also when a clock is wrong or is set back.
 */
public class HybridLogicalClock {

    /** How far a message may be ahead of the clock on the wall here: one minute. */
    public static final long MAX_AHEAD = 60_000;

    /** The counter has 16 bits in Go, so it must not get larger here. */
    static final int MAX_COUNTER = 65_535;

    /** One stamp. The counter counts the events for which the time did not move. */
    public record Timestamp(long wall, int counter) implements Comparable<Timestamp> {

        public boolean isLessThan(Timestamp other) {
            return compareTo(other) < 0;
        }

        /** The smallest stamp after this one. With a full counter, the time goes up by one. */
        Timestamp next() {
            return counter >= MAX_COUNTER ? new Timestamp(wall + 1, 0) : new Timestamp(wall, counter + 1);
        }

        @Override
        public int compareTo(Timestamp other) {
            int byWall = Long.compare(wall, other.wall);
            return byWall != 0 ? byWall : Integer.compare(counter, other.counter);
        }
    }

    private final LongSupplier wallClock;
    private Timestamp last = new Timestamp(0, 0);

    public HybridLogicalClock() {
        this(System::currentTimeMillis);
    }

    /** The clock on the wall is passed in, so a test can set it back. */
    public HybridLogicalClock(LongSupplier wallClock) {
        this.wallClock = wallClock;
    }

    /** Something happens here. The stamp is higher than all before it. */
    public synchronized Timestamp now() {
        last = later(new Timestamp(wallClock.getAsLong(), 0), last.next());
        return last;
    }

    /**
     * A message arrives. The stamp is higher than the one of the message, and higher than all
     * before it.
     *
     * @throws IllegalArgumentException when the message is too far ahead. Taking it would carry
     *         this clock along, and everybody who hears from it
     */
    public synchronized Timestamp receive(Timestamp msg) {
        long now = wallClock.getAsLong();
        if (msg.wall() > now + MAX_AHEAD) {
            throw new IllegalArgumentException("the message is " + (msg.wall() - now)
                    + " ms ahead of the clock here, and " + MAX_AHEAD + " is the limit");
        }
        last = later(new Timestamp(now, 0), later(last.next(), msg.next()));
        return last;
    }

    private static Timestamp later(Timestamp a, Timestamp b) {
        return a.compareTo(b) >= 0 ? a : b;
    }

    /** The last stamp. Asking for it does not move the clock. */
    public synchronized Timestamp timestamp() {
        return last;
    }
}
