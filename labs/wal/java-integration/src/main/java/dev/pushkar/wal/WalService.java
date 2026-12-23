package dev.pushkar.wal;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Application-level WAL service.
 *
 * <p>Wraps {@link WalClient} with:
 * <ul>
 *   <li>methods that take and return text
 *   <li>a cache of the last appends: a record you just wrote is read back
 *       from memory. The server has no index, so on a miss it reads the log
 *       file from the start
 *   <li>a health check: /actuator/health shows whether the log takes writes
 * </ul>
 *
 * <p>Why Caffeine and not Redis? The cache lives in this process, so a read
 * needs no trip over the network. And it only repeats what the log has.
 */
public class WalService implements HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(WalService.class);

    private final WalClient client;
    private final Cache<Long, byte[]> recentAppends;

    public WalService(WalClient client, WalProperties props) {
        this.client = client;
        this.recentAppends = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    /**
     * Append text to the WAL. Returns when it is on the disk.
     *
     * @return the offset of this record
     */
    public long append(String entry) {
        var bytes = entry.getBytes(StandardCharsets.UTF_8);
        long offset = client.append(bytes);
        recentAppends.put(offset, bytes);
        log.debug("appended offset={} bytes={}", offset, bytes.length);
        return offset;
    }

    /**
     * Retrieve the entry at {@code offset}.
     *
     * <p>From the cache when it was written a moment ago, from the log if not.
     */
    public String get(long offset) {
        var cached = recentAppends.getIfPresent(offset);
        if (cached != null) {
            return new String(cached, StandardCharsets.UTF_8);
        }

        return client.replay(offset).stream()
                .filter(r -> r.offset() == offset)
                .findFirst()
                .map(WalClient.WalRecord::asString)
                .orElseThrow(() -> new WalClient.WalException("offset not found: " + offset));
    }

    /**
     * All entries from {@code checkpoint} on.
     *
     * <p>Call this when the application starts. Save the offset up to which
     * your own data is safe: that is the next checkpoint.
     */
    public List<String> replaySince(long checkpoint) {
        return client.replay(checkpoint).stream()
                .map(WalClient.WalRecord::asString)
                .toList();
    }

    /** Reads from the cache and reads in total. Two counts, because Caffeine calls "no reads yet" a hit rate of 100%. */
    public String cacheHits() {
        var stats = recentAppends.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    // ── Spring Actuator health indicator ────────────────────────────────────
    // GET /actuator/health shows it as "walService"

    @Override
    public Health health() {
        try {
            var status = client.health();   // throws when the log has failed
            return Health.up()
                    .withDetail("nextOffset", status.nextOffset())
                    .withDetail("readsFromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down()
                    .withException(e)
                    .build();
        }
    }
}
