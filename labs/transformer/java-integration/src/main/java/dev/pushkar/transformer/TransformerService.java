package dev.pushkar.transformer;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.web.client.RestClient;

/**
 * What the rest of the application uses. Adds two things to {@link TransformerClient}:
 * a cache for answers, and a health check of the model server.
 */
public class TransformerService implements HealthIndicator {

    private final TransformerClient client;
    private final TransformerProperties props;
    private final RestClient server;
    private final Cache<String, String> answers;

    /** @param server knows the address of the model server, for the health check */
    public TransformerService(TransformerClient client, TransformerProperties props, RestClient server) {
        this.client = client;
        this.props = props;
        this.server = server;
        this.answers = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    /**
     * What the model writes after {@code text}.
     *
     * <p>Only with temperature 0 does the same text always get the same answer. So only
     * then an answer is kept: a cache should save work and not change what comes out.
     */
    public String complete(String text) {
        return props.temperature() == 0 ? answers.get(text, this::ask) : ask(text);
    }

    private String ask(String text) {
        return client.complete(text, props.maxTokens(), props.temperature());
    }

    /** Answers from the cache and questions in total. */
    public String cacheHits() {
        var stats = answers.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    /** GET /actuator/health shows it as "transformerService". */
    @Override
    public Health health() {
        try {
            var status = server.get().uri("/health").retrieve().body(ServerHealth.class);
            var health = status != null && status.modelLoaded() ? Health.up() : Health.down();
            return health
                    .withDetail("server", String.valueOf(status))
                    .withDetail("answersFromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down().withException(e).build();
        }
    }

    /** The server writes {@code model_loaded}. Without the annotation Jackson misses the value and stops. */
    record ServerHealth(@JsonProperty("model_loaded") boolean modelLoaded, String checkpoint) {}
}
