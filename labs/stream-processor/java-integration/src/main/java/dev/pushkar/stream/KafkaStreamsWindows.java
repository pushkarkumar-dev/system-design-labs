package dev.pushkar.stream;

import org.apache.kafka.common.serialization.Serdes;
import org.apache.kafka.common.utils.Bytes;
import org.apache.kafka.streams.KeyValue;
import org.apache.kafka.streams.StreamsBuilder;
import org.apache.kafka.streams.Topology;
import org.apache.kafka.streams.kstream.Consumed;
import org.apache.kafka.streams.kstream.Grouped;
import org.apache.kafka.streams.kstream.Materialized;
import org.apache.kafka.streams.kstream.Produced;
import org.apache.kafka.streams.kstream.Suppressed;
import org.apache.kafka.streams.kstream.Suppressed.BufferConfig;
import org.apache.kafka.streams.kstream.TimeWindows;
import org.apache.kafka.streams.state.WindowStore;

import java.time.Duration;

/**
 * v2 of this lab in Kafka Streams. {@code KafkaStreamsWindowsTest} sends the
 * same nine sales through it and gets the same sums.
 *
 * <p>Three things to know:
 * <ul>
 *   <li>The grace is the lag of v2. Time moves with the events here too: if no
 *       new event comes, no window closes.</li>
 *   <li>Without {@code suppress} there is a new sum after every event, and the
 *       reader has to replace the old one.</li>
 *   <li>The sums survive a crash. But an event counts exactly once only with
 *       {@code processing.guarantee=exactly_once_v2}. The default is
 *       {@code at_least_once}.</li>
 * </ul>
 */
public final class KafkaStreamsWindows {

    private KafkaStreamsWindows() {}

    /** From the topic "sales" to the topic "sums". The key of a sum is "window start, shop". */
    public static Topology topology(Duration size, Duration step, Duration grace) {
        var builder = new StreamsBuilder();
        builder.stream("sales", Consumed.with(Serdes.String(), Serdes.Long()))
                .groupByKey(Grouped.with(Serdes.String(), Serdes.Long()))
                .windowedBy(TimeWindows.ofSizeAndGrace(size, grace).advanceBy(step))
                .reduce(Long::sum, Materialized.<String, Long, WindowStore<Bytes, byte[]>>as("sums")
                        .withKeySerde(Serdes.String())
                        .withValueSerde(Serdes.Long()))
                .suppress(Suppressed.untilWindowCloses(BufferConfig.unbounded()))
                .toStream()
                .map((shop, sum) -> KeyValue.pair(shop.window().startTime() + " " + shop.key(), sum))
                .to("sums", Produced.with(Serdes.String(), Serdes.Long()));
        return builder.build();
    }
}
