package dev.pushkar.kafka;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings under {@code kafka-lite} in {@code application.yml}.
 *
 * @param baseUrl where the Go server listens
 * @param groupId the group that this application reads for
 * @param topic   the topic that it reads
 */
@ConfigurationProperties("kafka-lite")
public record KafkaLiteProperties(
        @DefaultValue("http://localhost:8080") String baseUrl,
        @DefaultValue("my-service") String groupId,
        @DefaultValue("orders") String topic
) {}
