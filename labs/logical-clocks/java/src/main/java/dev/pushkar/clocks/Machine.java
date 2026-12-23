package dev.pushkar.clocks;

import java.util.Map;
import java.util.function.LongSupplier;

/**
 * One machine with all the clocks. What it says and hears goes into the log.
 */
public class Machine {

    /** One line of text with all stamps. The Go server reads and writes the same JSON. */
    public record Message(String from, String text, long wall, long lamport,
                          Map<String, Long> vector, HybridLogicalClock.Timestamp hybrid) {}

    private final String name;
    private final LongSupplier wall;
    private final CausalEventLog log;
    private final LamportClock lamport = new LamportClock();
    private final VectorClock vector;
    private final HybridLogicalClock hybrid;

    public Machine(String name, LongSupplier wall, CausalEventLog log) {
        this.name = name;
        this.wall = wall;
        this.log = log;
        this.vector = new VectorClock(name);
        this.hybrid = new HybridLogicalClock(wall);
    }

    public synchronized Message say(String text) {
        var message = new Message(name, text, wall.getAsLong(), lamport.send(), vector.send(), hybrid.now());
        log.add(new CausalEventLog.CausalEvent(name, text, message.vector()));
        return message;
    }

    /** From now on, everything that this machine says has higher stamps than the message. */
    public synchronized void hear(Message message) {
        hybrid.receive(message.hybrid());   // first, because it may refuse
        lamport.receive(message.lamport());
        vector.receive(message.vector());
        log.add(new CausalEventLog.CausalEvent(message.from(), message.text(), message.vector()));
    }
}
