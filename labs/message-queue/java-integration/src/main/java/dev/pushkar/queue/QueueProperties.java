package dev.pushkar.queue;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings under {@code queue} in {@code application.yml}.
 *
 * @param baseUrl     where the Go server listens
 * @param waitSeconds how long a worker waits for a message, 20 at most
 */
@ConfigurationProperties("queue")
public record QueueProperties(
        @DefaultValue("http://localhost:8080") String baseUrl,
        @DefaultValue("3") int waitSeconds
) {}
