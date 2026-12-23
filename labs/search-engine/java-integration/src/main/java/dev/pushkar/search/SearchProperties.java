package dev.pushkar.search;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings under {@code search.*} in application.yml.
 *
 * @param baseUrl address of the Rust server
 * @param limit   how many articles a search returns at most
 */
@ConfigurationProperties(prefix = "search")
public record SearchProperties(String baseUrl, int limit) {

    public SearchProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
        if (limit <= 0) limit = 10;
    }
}
