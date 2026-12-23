package dev.pushkar.inference;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where the engine is. Bound from {@code inference.base-url} in {@code application.yml}.
 * The model, max-tokens and the temperature belong to Spring AI, under {@code spring.ai.openai}.
 */
@ConfigurationProperties(prefix = "inference")
public record InferenceProperties(String baseUrl) {
    public InferenceProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8000";
    }
}
