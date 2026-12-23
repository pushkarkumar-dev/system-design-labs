package dev.pushkar.stream;

import org.apache.kafka.common.serialization.LongDeserializer;
import org.apache.kafka.common.serialization.LongSerializer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.apache.kafka.streams.StreamsConfig;
import org.apache.kafka.streams.TopologyTestDriver;
import org.apache.kafka.streams.state.BuiltInDslStoreSuppliers;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/** Runs the topology without a Kafka cluster. */
class KafkaStreamsWindowsTest {

    private static final Duration MINUTE = Duration.ofMinutes(1);

    /** What came out after which sale. */
    private static List<String> run(Duration step, Duration grace) {
        var config = new Properties();
        config.put(StreamsConfig.DSL_STORE_SUPPLIERS_CLASS_CONFIG,
                BuiltInDslStoreSuppliers.InMemoryDslStoreSuppliers.class);
        var out = new ArrayList<String>();
        try (var driver = new TopologyTestDriver(KafkaStreamsWindows.topology(MINUTE, step, grace), config)) {
            var sales = driver.createInputTopic("sales", new StringSerializer(), new LongSerializer());
            var sums = driver.createOutputTopic("sums", new StringDeserializer(), new LongDeserializer());
            for (var sale : StreamDemoApplication.SALES) {
                sales.pipeInput(sale.key(), sale.value(), sale.time());
                sums.readKeyValuesToList().forEach(sum ->
                        out.add("after " + sale.value() + ": " + sum.key + " " + sum.value));
            }
        }
        return out;
    }

    /** The Go server closes the same windows after the same sales, with the same sums. */
    @Test
    void gives_the_same_sums_as_v2() {
        assertThat(run(MINUTE, Duration.ofSeconds(5))).containsExactly(
                "after 50: 2026-01-01T12:00:00Z shop 70",
                "after 70: 2026-01-01T12:01:00Z shop 140",
                "after 90: 2026-01-01T12:02:00Z shop 70");
    }

    @Test
    void without_grace_it_loses_the_slow_sale_like_v1() {
        assertThat(run(MINUTE, Duration.ZERO)).containsExactly(
                "after 30: 2026-01-01T12:00:00Z shop 30",
                "after 70: 2026-01-01T12:01:00Z shop 140",
                "after 90: 2026-01-01T12:02:00Z shop 70");
    }
}
