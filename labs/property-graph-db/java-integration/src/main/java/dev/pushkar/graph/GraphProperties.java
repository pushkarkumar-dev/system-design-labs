package dev.pushkar.graph;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code graph.*} in application.yml.
 *
 * @param baseUrl address of the Rust server
 */
@ConfigurationProperties(prefix = "graph")
public record GraphProperties(String baseUrl) {

    public GraphProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:7878";
    }
}
