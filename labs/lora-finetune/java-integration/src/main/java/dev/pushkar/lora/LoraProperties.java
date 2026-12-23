package dev.pushkar.lora;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * Settings under {@code lora} in application.yml.
 *
 * @param baseUrl where the lab's server listens
 * @param timeout how long to wait for an answer. Training takes the longest.
 */
@ConfigurationProperties(prefix = "lora")
public record LoraProperties(
        @DefaultValue("http://127.0.0.1:8000") String baseUrl,
        @DefaultValue("60s") Duration timeout
) {}
