package dev.pushkar.sql;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code mini-sql.*} in application.yml.
 *
 * @param baseUrl          address of the Rust server
 * @param connectTimeoutMs how long to wait for a connection
 * @param readTimeoutMs    how long to wait for an answer
 */
@ConfigurationProperties(prefix = "mini-sql")
public record SqlProperties(String baseUrl, int connectTimeoutMs, int readTimeoutMs) {

    public SqlProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:7070";
        if (connectTimeoutMs <= 0) connectTimeoutMs = 3_000;
        if (readTimeoutMs <= 0) readTimeoutMs = 5_000;
    }
}
