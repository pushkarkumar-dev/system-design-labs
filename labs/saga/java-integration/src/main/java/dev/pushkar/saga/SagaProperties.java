package dev.pushkar.saga;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * The settings under {@code saga.*}.
 *
 * @param baseUrl where the Go coordinator is
 * @param timeout how long to wait for one answer. An undo can take the coordinator a while
 * @param tries   how often to send an order that gets no answer
 * @param pause   how long to wait before the next try
 */
@ConfigurationProperties(prefix = "saga")
public record SagaProperties(String baseUrl, Duration timeout, Integer tries, Duration pause) {
    public SagaProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8090";
        if (timeout == null) timeout = Duration.ofSeconds(30);
        if (tries == null) tries = 3;
        if (pause == null) pause = Duration.ofSeconds(1);
    }
}
