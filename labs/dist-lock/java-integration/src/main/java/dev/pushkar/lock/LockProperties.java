package dev.pushkar.lock;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * The settings under {@code dist-lock.*}.
 *
 * @param serviceUrl    where the Go server is
 * @param defaultTtl    how long a lock lasts when the caller does not say it
 * @param retryAttempts how often to ask for a lock that somebody else has
 * @param retryDelay    how long to wait before asking again
 */
@ConfigurationProperties(prefix = "dist-lock")
public record LockProperties(String serviceUrl, Duration defaultTtl, Integer retryAttempts, Duration retryDelay) {
    public LockProperties {
        if (serviceUrl == null || serviceUrl.isBlank()) serviceUrl = "http://localhost:8080";
        if (defaultTtl == null) defaultTtl = Duration.ofSeconds(5);
        if (retryAttempts == null) retryAttempts = 30;
        if (retryDelay == null) retryDelay = Duration.ofMillis(200);
    }
}
