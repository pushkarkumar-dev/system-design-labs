package dev.pushkar.ratelimit;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;
import java.util.Map;

/**
 * The settings under {@code rate-limiter} in {@code application.yml}.
 *
 * @param serviceUrl where the Go server is
 * @param timeout    how long a request waits for its answer
 * @param apiKeys    the API keys that we gave out, and the tier of each one
 * @param enabled    false switches the limiter off
 */
@ConfigurationProperties("rate-limiter")
public record RateLimiterProperties(
        @DefaultValue("http://localhost:8080") String serviceUrl,
        @DefaultValue("200ms") Duration timeout,
        @DefaultValue Map<String, String> apiKeys,
        @DefaultValue("true") boolean enabled
) {}
