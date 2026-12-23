package dev.pushkar.pubsub;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings under {@code pubsub} in {@code application.yml}.
 *
 * @param brokerUrl   where the Go server listens
 * @param waitSeconds how long a subscriber waits for a message, 20 at most
 */
@ConfigurationProperties("pubsub")
public record PubSubProperties(
        @DefaultValue("http://localhost:8080") String brokerUrl,
        @DefaultValue("1") int waitSeconds
) {}
