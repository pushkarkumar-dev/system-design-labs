package dev.pushkar.lsm;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/** The settings under {@code lsm} in application.yml, with a default for each. */
@ConfigurationProperties(prefix = "lsm")
public record LsmProperties(
        /** Base URL of the Rust LSM server. */
        String baseUrl,
        CacheProperties cache
) {
    public LsmProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
        if (cache == null)   cache = new CacheProperties(10_000, Duration.ofMinutes(10));
    }

    /**
     * @param maxEntries how many values stay in memory
     * @param ttl        how long a value stays there. When another process writes
     *                   the same keys, this is how long a read can be out of date.
     */
    public record CacheProperties(int maxEntries, Duration ttl) {}
}
