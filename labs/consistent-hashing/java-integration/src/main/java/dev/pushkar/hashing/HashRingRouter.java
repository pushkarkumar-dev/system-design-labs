package dev.pushkar.hashing;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

import java.util.List;

/**
 * Says where to send a request for a key.
 *
 * <pre>{@code
 *   String addr = router.routeRequest("user:42:profile");
 *   cacheClient.get(addr, "user:42:profile");
 * }</pre>
 *
 * <p>The answers are remembered, so most lookups need no trip over the network.
 * When this application adds or removes a server, it forgets all of them.
 *
 * <p>But another application can change the ring too, and this one does not
 * hear about it. So {@code ring.cache.ttl} is how long a request can go to the
 * wrong server. Clients of big systems keep a copy of the whole ring instead
 * and get a message when it changes.
 */
public class HashRingRouter implements HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(HashRingRouter.class);

    private final HashRingClient client;
    private final Cache<String, HashRingClient.Route> routes;

    public HashRingRouter(HashRingClient client, HashRingProperties props) {
        this.client = client;
        this.routes = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    /** The address of the first server of a key. */
    public String routeRequest(String key) {
        return route(key).addr();
    }

    /**
     * All servers with the key. Write to each of them. Read from the first one,
     * and from the next one when it does not answer.
     */
    public List<HashRingClient.NodeInfo> servers(String key) {
        return route(key).all();
    }

    private HashRingClient.Route route(String key) {
        return routes.get(key, client::route);
    }

    /**
     * Put a server on the ring. Only a part of the keys moves, but we cannot
     * see which ones without asking for each. So forget all answers.
     */
    public void addNode(String name, String addr) {
        client.addNode(name, addr);
        routes.invalidateAll();
        log.info("server added: {} at {}", name, addr);
    }

    /** Take a server off the ring and forget all answers. */
    public void removeNode(String name) {
        client.removeNode(name);
        routes.invalidateAll();
        log.info("server removed: {}", name);
    }

    /** Two counts, because Caffeine calls "no lookups yet" a hit rate of 100%. */
    public String cacheHits() {
        var stats = routes.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    // ── Spring Actuator health indicator ────────────────────────────────────
    // GET /actuator/health shows it as "hashRingRouter"

    @Override
    public Health health() {
        try {
            return Health.up()
                    .withDetail("nodes", client.health().nodes())
                    .withDetail("lookupsFromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down()
                    .withException(e)
                    .build();
        }
    }
}
