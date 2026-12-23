package dev.pushkar.tsdb;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Settings under {@code tsdb.*} in application.yml.
 *
 * @param baseUrl      address of the Rust server
 * @param pushInterval how often the metrics are sent
 */
@ConfigurationProperties(prefix = "tsdb")
public record TsdbProperties(String baseUrl, Duration pushInterval) {

    public TsdbProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8080";
        if (pushInterval == null) pushInterval = Duration.ofSeconds(10);
    }
}
