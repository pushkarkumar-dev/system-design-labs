package dev.pushkar.eval;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code eval} in application.yml.
 *
 * @param baseUrl where the Python server listens
 */
@ConfigurationProperties(prefix = "eval")
public record EvalProperties(String baseUrl) {

    public EvalProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8000";
    }
}
