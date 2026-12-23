package dev.pushkar.promptopt;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code prompt-opt} in application.yml.
 *
 * @param baseUrl where the Python server listens
 */
@ConfigurationProperties(prefix = "prompt-opt")
public record PromptOptProperties(String baseUrl) {

    public PromptOptProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8000";
    }
}
