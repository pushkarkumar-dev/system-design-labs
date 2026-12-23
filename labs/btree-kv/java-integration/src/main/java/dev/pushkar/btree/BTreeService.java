package dev.pushkar.btree;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * What an application uses: {@link BTreeClient} with a cache in front of it.
 *
 * <ul>
 *   <li>A record that was read or written a moment ago comes from memory,
 *       without a trip to the server.
 *   <li>A range always goes to the server. The cache has single records and
 *       cannot know which keys of a range are missing in it.
 *   <li>/actuator/health shows whether the server answers.
 * </ul>
 *
 * <p>The cache only knows the writes that go through this object. When a second
 * application writes to the same server, this one can serve an old value until
 * {@code btree.cache.ttl} is over.
 */
public class BTreeService implements HealthIndicator {

    private final BTreeClient client;
    private final Cache<String, String> cache;

    public BTreeService(BTreeClient client, BTreeProperties props) {
        this.client = client;
        this.cache = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    /** From the cache, or else from the server. */
    public Optional<String> get(String key) {
        return Optional.ofNullable(cache.get(key, k -> client.get(k).orElse(null)));
    }

    public void put(String key, String value) {
        write(key, () -> {
            client.put(key, value);
            return value;
        });
    }

    public void delete(String key) {
        write(key, () -> {
            client.delete(key);
            return null; // takes the key out of the cache
        });
    }

    /**
     * Caffeine lets only one thread at a time load or change a key. So a slow read
     * cannot put the old value back into the cache after the write.
     *
     * <p>After an error nobody knows which value the server has. Then the cache
     * forgets the key, and the next read asks the server.
     */
    private void write(String key, Supplier<String> request) {
        try {
            cache.asMap().compute(key, (k, old) -> request.get());
        } catch (RuntimeException e) {
            cache.invalidate(key);
            throw e;
        }
    }

    /** All records with start &lt;= key &lt;= end, in the order of their keys. */
    public List<BTreeClient.KeyValue> range(String start, String end) {
        return client.range(start, end);
    }

    /** Reads from the cache and reads in total. Two counts, because Caffeine calls "no reads yet" a hit rate of 100%. */
    public String cacheHits() {
        var stats = cache.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    // ── Spring Actuator health indicator ────────────────────────────────────
    // GET /actuator/health shows it as "btreeService"

    @Override
    public Health health() {
        try {
            var status = client.health(); // throws when the tree has stopped
            return Health.up()
                    .withDetail("engine", status.engine())
                    .withDetail("readsFromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down()
                    .withException(e)
                    .build();
        }
    }
}
