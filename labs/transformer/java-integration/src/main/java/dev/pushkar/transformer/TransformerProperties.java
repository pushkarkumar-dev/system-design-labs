package dev.pushkar.transformer;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * The settings under {@code transformer} in application.yml. The address of the
 * model server is not here: Spring AI reads it from {@code spring.ai.openai.base-url}.
 *
 * @param maxTokens   how many tokens the model writes for one answer
 * @param temperature 0 takes the likeliest token every time, 1 throws dice
 */
@ConfigurationProperties(prefix = "transformer")
public record TransformerProperties(
        @DefaultValue("2") int maxTokens,
        @DefaultValue("0") double temperature,
        @DefaultValue CacheProperties cache
) {
    /**
     * @param maxEntries how many answers are kept
     * @param ttl        how long one is kept. A newly trained model answers differently
     */
    public record CacheProperties(
            @DefaultValue("500") int maxEntries,
            @DefaultValue("10m") Duration ttl
    ) {}
}
