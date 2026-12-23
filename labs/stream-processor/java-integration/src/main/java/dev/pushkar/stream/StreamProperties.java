package dev.pushkar.stream;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings under {@code stream-processor} in {@code application.yml}.
 *
 * @param baseUrl where the Go server listens
 */
@ConfigurationProperties("stream-processor")
public record StreamProperties(@DefaultValue("http://localhost:8080") String baseUrl) {}
