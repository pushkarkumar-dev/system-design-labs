package dev.pushkar.kafka;

import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.util.Map;

/**
 * Sends messages, like {@code KafkaTemplate.send()}.
 *
 * <p>Kafka itself speaks its own protocol over TCP. This broker speaks HTTP, so
 * a {@link RestClient} is enough. What you get back is the same: the number of
 * the message in its partition.
 *
 * <p>When a call throws, the message may be in the log or not: the answer can
 * get lost on its way. A retry can then store it twice.
 */
public class KafkaLiteProducer {

    private final RestClient http;

    public KafkaLiteProducer(String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /** Sends to partition 0. */
    public ProduceResult send(String topic, String message) {
        return send(topic, 0, message);
    }

    public ProduceResult send(String topic, int partition, String message) {
        return http.post()
                .uri("/produce")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("topic", topic, "partition", partition, "message", message))
                .retrieve()
                .body(ProduceResult.class);
    }

    public record ProduceResult(String topic, int partition, long offset) {}
}
