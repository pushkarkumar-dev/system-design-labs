package dev.pushkar.cdn;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * The settings under {@code cdn} in {@code application.yml}.
 *
 * @param edgeUrl where the Go edge is
 * @param timeout how long we wait for it
 */
@ConfigurationProperties("cdn")
public record CdnProperties(
        @DefaultValue("http://localhost:8080") String edgeUrl,
        @DefaultValue("500ms") Duration timeout
) {}
