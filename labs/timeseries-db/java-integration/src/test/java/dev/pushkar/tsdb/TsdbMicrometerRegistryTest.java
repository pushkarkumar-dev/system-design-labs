package dev.pushkar.tsdb;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MockClock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/** What the registry makes out of gauges, counters and timers. The clock is moved by hand. */
class TsdbMicrometerRegistryTest {

    private static final Duration STEP = Duration.ofSeconds(10);

    /** A client that keeps the requests instead of sending them. */
    static class Recorder extends TsdbClient {
        final List<List<NewPoint>> requests = new ArrayList<>();

        Recorder() { super("http://localhost"); }

        @Override
        public Inserted insert(List<NewPoint> points) {
            requests.add(points);
            return new Inserted(points.size(), 0);
        }

        Map<String, Double> last() {
            var values = new LinkedHashMap<String, Double>();
            requests.get(requests.size() - 1).forEach(point -> values.put(point.metric(), point.value()));
            return values;
        }
    }

    private final Recorder client = new Recorder();
    private final MockClock clock = new MockClock();
    private final TsdbMicrometerRegistry registry =
            new TsdbMicrometerRegistry(client, new TsdbProperties(null, STEP), clock);

    @AfterEach
    void close() {
        registry.close();
    }

    /** The old version wrote both into one metric with the same time. */
    @Test
    void gauges_with_different_tags_are_different_metrics() {
        Gauge.builder("jvm.memory.used", () -> 40).tags("area", "heap", "id", "Eden").register(registry);
        Gauge.builder("jvm.memory.used", () -> 7).tags("area", "nonheap", "id", "Metaspace").register(registry);

        registry.publish();

        assertThat(client.last()).containsOnly(
                Map.entry("jvm.memory.used{area=heap,id=Eden}", 40.0),
                Map.entry("jvm.memory.used{area=nonheap,id=Metaspace}", 7.0));
    }

    @Test
    void all_points_of_a_step_go_out_in_one_request_with_one_time() {
        for (int i = 0; i < 7; i++) {
            Gauge.builder("queue." + i, () -> 1).register(registry);
        }
        registry.publish();

        assertThat(client.requests).hasSize(1);
        assertThat(client.requests.get(0)).hasSize(7)
                .allMatch(point -> point.timestamp() == clock.wallTime());
    }

    @Test
    void a_counter_gives_what_was_added_in_the_last_step() {
        Counter orders = registry.counter("orders");
        orders.increment(3);
        clock.add(STEP);
        registry.publish();
        assertThat(client.last()).containsEntry("orders.count", 3.0);

        clock.add(STEP);
        registry.publish();
        assertThat(client.last()).containsEntry("orders.count", 0.0);
    }

    @Test
    void a_timer_has_a_count_a_total_and_a_max() {
        registry.timer("request", "path", "/a").record(Duration.ofMillis(20));
        registry.timer("request", "path", "/a").record(Duration.ofMillis(30));
        clock.add(STEP);
        registry.publish();

        assertThat(client.last()).containsEntry("request.count{path=/a}", 2.0)
                .containsEntry("request.total{path=/a}", 50.0)
                .containsKey("request.max{path=/a}");
    }

    @Test
    void a_value_that_is_not_a_number_is_left_out() {
        Gauge.builder("unknown", () -> Double.NaN).register(registry);
        Gauge.builder("known", () -> 1).register(registry);
        registry.publish();
        assertThat(client.last()).containsOnlyKeys("known");
    }

    @Test
    void when_the_server_is_down_the_application_goes_on() {
        var broken = new TsdbClient("http://localhost") {
            @Override
            public Inserted insert(List<NewPoint> points) { throw new IllegalStateException("no server"); }
        };
        var registry = new TsdbMicrometerRegistry(broken, new TsdbProperties(null, STEP), clock);
        // Closing sends the last step.
        assertThatCode(registry::close).doesNotThrowAnyException();
    }
}
