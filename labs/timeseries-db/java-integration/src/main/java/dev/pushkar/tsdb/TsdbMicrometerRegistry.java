package dev.pushkar.tsdb;

import io.micrometer.core.instrument.Clock;
import io.micrometer.core.instrument.Measurement;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.Statistic;
import io.micrometer.core.instrument.step.StepMeterRegistry;
import io.micrometer.core.instrument.step.StepRegistryConfig;
import io.micrometer.core.instrument.util.NamedThreadFactory;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * Sends everything that Micrometer measures to the Rust server, once per step.
 *
 * <p>{@link StepMeterRegistry} calls {@link #publish()} from its own thread. A counter gives what was
 * added in the last step, not the sum since the start, so that the sum of an hour is
 * really what happened in this hour. If the server can't be reached, the points of this
 * step are lost, Micrometer writes a warning, and the application goes on.
 */
public class TsdbMicrometerRegistry extends StepMeterRegistry {

    private final TsdbClient client;

    public TsdbMicrometerRegistry(TsdbClient client, TsdbProperties props, Clock clock) {
        super(config(props.pushInterval()), clock);
        this.client = client;
        start(new NamedThreadFactory("tsdb-publisher"));
    }

    @Override
    protected void publish() {
        long now = clock.wallTime();
        List<TsdbClient.NewPoint> points = new ArrayList<>();
        for (Meter meter : getMeters()) {
            for (Measurement measurement : meter.measure()) {
                double value = measurement.getValue();
                if (Double.isFinite(value)) { // JSON has no NaN
                    points.add(new TsdbClient.NewPoint(name(meter.getId(), measurement.getStatistic()), now, value));
                }
            }
        }
        client.insert(points);
    }

    /**
     * {@code jvm.memory.used{area=nonheap,id=Metaspace}}. The tags are part of the name: without them
     * all kinds of memory would be written into one metric. A timer has a count, a total and a max.
     */
    static String name(Meter.Id id, Statistic statistic) {
        String name = id.getName();
        if (statistic != Statistic.VALUE && statistic != Statistic.UNKNOWN) {
            name += "." + statistic.getTagValueRepresentation();
        }
        String tags = id.getTags().stream()
                .map(tag -> tag.getKey() + "=" + tag.getValue())
                .collect(Collectors.joining(",", "{", "}"));
        return id.getTags().isEmpty() ? name : name + tags;
    }

    @Override
    protected TimeUnit getBaseTimeUnit() {
        return TimeUnit.MILLISECONDS;
    }

    private static StepRegistryConfig config(Duration step) {
        return new StepRegistryConfig() {
            @Override public String prefix() { return "tsdb"; }
            @Override public String get(String key) { return null; }
            @Override public Duration step() { return step; }
        };
    }
}
