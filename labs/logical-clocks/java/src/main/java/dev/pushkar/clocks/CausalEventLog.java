package dev.pushkar.clocks;

import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Collects events from many machines and puts them into an order in which every
 * reason stands above its effect.
 */
@Service
public class CausalEventLog {

    /**
     * One line of the log.
     *
     * @param nodeId  the machine on which it happened
     * @param payload what happened
     * @param vector  the stamp of the vector clock
     */
    public record CausalEvent(String nodeId, String payload, Map<String, Long> vector) {}

    /**
     * When A is a reason for B, B knows everything that A knows and more, so the sum of its
     * numbers is larger. For two events at the same time any order is right, and the name decides.
     *
     * <p>Do not decide those by the time of day. With one clock that is wrong, A can be before B,
     * B before C and C before A, all at once. Then the sort puts an effect above its reason, or it
     * throws "Comparison method violates its general contract".
     */
    static final Comparator<CausalEvent> CAUSAL_ORDER = Comparator
            .comparingLong((CausalEvent e) -> e.vector().values().stream().mapToLong(Long::longValue).sum())
            .thenComparing(CausalEvent::nodeId);

    private final List<CausalEvent> events = new CopyOnWriteArrayList<>();

    public void add(CausalEvent event) {
        events.add(event);
    }

    /** In an order in which every reason stands above its effect. */
    public List<CausalEvent> getEventsInCausalOrder() {
        return events.stream().sorted(CAUSAL_ORDER).toList();
    }

    /** In the order in which they arrived. */
    public List<CausalEvent> getAllEventsRaw() {
        return List.copyOf(events);
    }
}
