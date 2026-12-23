package dev.pushkar.hashing;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Settings, read from {@code application.yml}:
 *
 * <pre>{@code
 * ring:
 *   base-url: http://localhost:8080
 *   cache:
 *     max-entries: 5000
 *     ttl: 30s
 * }</pre>
 */
@ConfigurationProperties(prefix = "ring")
public record HashRingProperties(String baseUrl, CacheProperties cache) {

    /** Defaults for everything that is not in the file. */
    public HashRingProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
        if (cache == null)   cache = new CacheProperties(5_000, Duration.ofSeconds(30));
    }

    /**
     * @param maxEntries how many answers to remember
     * @param ttl        how long an answer can be wrong after somebody else
     *                   changed the ring
     */
    public record CacheProperties(int maxEntries, Duration ttl) {}
}
