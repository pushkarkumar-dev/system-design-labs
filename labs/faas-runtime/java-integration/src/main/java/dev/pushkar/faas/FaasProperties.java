package dev.pushkar.faas;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * @param baseUrl where this lab's server is
 * @param timeout how long to wait for an answer. It has to be longer than the
 *                timeout of the function, or this side gives up first
 */
@ConfigurationProperties(prefix = "faas")
public record FaasProperties(
        @DefaultValue("http://localhost:8080") String baseUrl,
        @DefaultValue("5s") Duration timeout
) {}
