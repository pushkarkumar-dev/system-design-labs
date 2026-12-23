package dev.pushkar.clocks;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class CausalEventLogTest {

    private final CausalEventLog log = new CausalEventLog();

    private String sorted() {
        return log.getEventsInCausalOrder().stream()
                .map(CausalEventLog.CausalEvent::payload).collect(Collectors.joining(" "));
    }

    /**
     * A reason, its effect, and an event that nobody of the two knew about. When that one was
     * compared by the time of day, three of the six orders put the effect first.
     */
    @ParameterizedTest
    @ValueSource(strings = {"012", "021", "102", "120", "201", "210"})
    void the_reason_stands_first_in_whatever_order_they_arrive(String order) {
        var events = List.of(
                new CausalEventLog.CausalEvent("A", "reason", Map.of("A", 1L)),
                new CausalEventLog.CausalEvent("B", "effect", Map.of("A", 1L, "B", 2L)),
                new CausalEventLog.CausalEvent("C", "other", Map.of("C", 1L)));
        order.chars().map(c -> c - '0').forEach(i -> log.add(events.get(i)));
        assertThat(sorted()).isEqualTo("reason other effect");
    }

    /** Four machines talk at random. No effect may stand above its reason. */
    @Test
    void a_long_random_log() {
        for (int seed = 0; seed < 50; seed++) {
            var random = new Random(seed);
            var log = new CausalEventLog();
            var clocks = List.of(new VectorClock("A"), new VectorClock("B"), new VectorClock("C"), new VectorClock("D"));
            for (int i = 0; i < 60; i++) {
                var from = clocks.get(random.nextInt(4));
                var vector = from.send();
                log.add(new CausalEventLog.CausalEvent(from.getNodeId(), "event " + i, vector));
                if (random.nextBoolean()) clocks.get(random.nextInt(4)).receive(vector);
            }
            var sorted = log.getEventsInCausalOrder();
            for (int i = 0; i < sorted.size(); i++) {
                for (int j = i + 1; j < sorted.size(); j++) {
                    assertThat(VectorClock.happensBefore(sorted.get(j).vector(), sorted.get(i).vector()))
                            .as("seed %d: %s stands above its reason %s", seed, sorted.get(i), sorted.get(j))
                            .isFalse();
                }
            }
        }
    }
}
