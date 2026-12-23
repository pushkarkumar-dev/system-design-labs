package dev.pushkar.btree;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Typed configuration for the B+tree integration, from {@code application.yml}:
 *
 * <pre>
 * btree:
 *   base-url: http://localhost:8080
 *   cache:
 *     max-entries: 10000
 *     ttl: 10m
 * </pre>
 */
@ConfigurationProperties(prefix = "btree")
public record BTreeProperties(
        /** Base URL of the Rust B+tree server. */
        String baseUrl,
        CacheProperties cache
) {
    public BTreeProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
        if (cache == null)   cache = new CacheProperties(10_000, Duration.ofMinutes(10));
    }

    /**
     * @param maxEntries how many records stay in memory.
     * @param ttl        how long a record stays after it was read from the server
     *                   or written. This is also how old a value can be when another
     *                   application changes it.
     */
    public record CacheProperties(int maxEntries, Duration ttl) {}
}
