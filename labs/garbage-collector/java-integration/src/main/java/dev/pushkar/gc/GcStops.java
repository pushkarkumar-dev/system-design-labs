package dev.pushkar.gc;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.springframework.stereotype.Component;

import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryPoolMXBean;
import java.lang.management.MemoryType;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * How often and how long the JVM stopped this program to collect garbage.
 *
 * <p>Spring Boot's actuator measures it for you, in the timer
 * {@code jvm.gc.pause}. This is the number to watch in a real service. In the
 * lab it is {@code pauses()}, counted in objects instead of milliseconds.
 */
@Component
public class GcStops {

    /** All stops of one kind, for example "end of minor GC" (young objects only). */
    public record Kind(String action, String cause, long count, double longestMs) {}

    private final MeterRegistry meters;

    public GcStops(MeterRegistry meters) {
        this.meters = meters;
    }

    public List<Kind> soFar() {
        return meters.find("jvm.gc.pause").timers().stream().map(GcStops::kind).toList();
    }

    private static Kind kind(Timer timer) {
        return new Kind(
                timer.getId().getTag("action"),
                timer.getId().getTag("cause"),
                timer.count(),
                timer.max(TimeUnit.MILLISECONDS));
    }

    /** The collectors this JVM was started with, and the parts it cut its memory into. */
    public static List<String> collectors() {
        return ManagementFactory.getGarbageCollectorMXBeans().stream()
                .map(GarbageCollectorMXBean::getName)
                .toList();
    }

    public static List<String> partsOfTheHeap() {
        return ManagementFactory.getMemoryPoolMXBeans().stream()
                .filter(pool -> pool.getType() == MemoryType.HEAP)
                .map(MemoryPoolMXBean::getName)
                .toList();
    }
}
