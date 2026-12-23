package dev.pushkar.speculative;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code speculative} in application.yml.
 *
 * @param baseUrl   where the Python server listens
 * @param maxTokens the longest answer to ask for
 */
@ConfigurationProperties(prefix = "speculative")
public record SpeculativeProperties(String baseUrl, int maxTokens) {

    public SpeculativeProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8000";
        if (maxTokens <= 0) maxTokens = 40;
    }
}
