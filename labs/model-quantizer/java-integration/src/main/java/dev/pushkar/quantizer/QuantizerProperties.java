package dev.pushkar.quantizer;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code quantizer} in application.yml.
 *
 * @param baseUrl where the Python server listens
 */
@ConfigurationProperties(prefix = "quantizer")
public record QuantizerProperties(String baseUrl) {

    public QuantizerProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8000";
    }
}
