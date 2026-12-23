package dev.pushkar.lsm;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

import java.util.Optional;

/**
 * The store with a cache in front of it.
 *
 * <p>A get of an LSM tree may have to look into several files. A key that is
 * read often should not do that every time, so its value stays in this process.
 * RocksDB has a cache like this inside: its block cache.
 *
 * <p>The cache belongs to one process. When another one writes the same key,
 * this one can give back the old value until the ttl is over.
 */
public class LsmService implements HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(LsmService.class);

    private final LsmClient client;
    private final Cache<String, String> cache;

    public LsmService(LsmClient client, LsmProperties props) {
        this.client = client;
        this.cache = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    /** Writes to the store first, and only then to the cache. */
    public void put(String key, String value) {
        // If the put fails, nobody knows which value the store has. So the old one goes.
        cache.invalidate(key);
        client.put(key, value);
        cache.put(key, value);
        log.debug("put {}", key);
    }

    /** From the cache if it is there, from the store if not. */
    public Optional<String> get(String key) {
        var cached = cache.getIfPresent(key);
        if (cached != null) {
            return Optional.of(cached);
        }
        var stored = client.get(key);
        stored.ifPresent(value -> cache.put(key, value));
        return stored;
    }

    public void delete(String key) {
        try {
            client.delete(key);
        } finally {
            cache.invalidate(key); // also after an error: the key may be gone
        }
        log.debug("deleted {}", key);
    }

    /** Reads from the cache and reads in total. Two counts, because Caffeine calls "no reads yet" a hit rate of 100%. */
    public String cacheHits() {
        var stats = cache.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    // ── Spring Actuator health indicator ────────────────────────────────────
    // GET /actuator/health shows it as "lsmService"

    @Override
    public Health health() {
        try {
            var status = client.health();   // throws when the store has failed
            return Health.up()
                    .withDetail("files", status.files())
                    .withDetail("readsFromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down()
                    .withException(e)
                    .build();
        }
    }
}
