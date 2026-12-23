package dev.pushkar.tokenizer;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/** The settings under {@code tokenizer} in application.yml. */
@ConfigurationProperties(prefix = "tokenizer")
public record TokenizerProperties(
        /** Address of the Python tokenizer server. */
        String baseUrl,
        CacheProperties cache
) {
    public TokenizerProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8000";
        if (cache == null)   cache = new CacheProperties(1_000, Duration.ofMinutes(10));
    }

    /**
     * @param maxEntries how many texts stay in the cache
     * @param ttl        how long an answer stays valid
     */
    public record CacheProperties(long maxEntries, Duration ttl) {}
}
