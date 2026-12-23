package dev.pushkar.vector;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Settings under {@code vector.*} in application.yml.
 *
 * @param baseUrl address of the Rust server
 * @param timeout how long to wait for a connection, and for an answer
 */
@ConfigurationProperties(prefix = "vector")
public record VectorProperties(String baseUrl, Duration timeout) {

    public VectorProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8088";
        if (timeout == null) timeout = Duration.ofSeconds(5);
    }
}
