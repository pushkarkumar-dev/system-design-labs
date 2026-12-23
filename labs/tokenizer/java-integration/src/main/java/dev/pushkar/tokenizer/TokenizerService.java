package dev.pushkar.tokenizer;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;

import java.util.List;

/**
 * The tokenizer server, with a cache in front of it and a health check.
 *
 * <p>The cache is safe because the same text always gives the same tokens, as
 * long as the server keeps its rules. After a new training call
 * {@link #forgetEverything()}, or the old numbers stay until they expire.
 *
 * <p>It pays off for texts that come again and again, such as a system prompt.
 */
public class TokenizerService implements HealthIndicator {

    private final TokenizerClient client;
    private final Cache<String, TokenizerClient.TokenizeResult> cache;

    public TokenizerService(TokenizerClient client, TokenizerProperties props) {
        this.client = client;
        this.cache = Caffeine.newBuilder()
                .maximumSize(props.cache().maxEntries())
                .expireAfterWrite(props.cache().ttl())
                .recordStats()
                .build();
    }

    public TokenizerClient.TokenizeResult tokenize(String text) {
        return cache.get(text, client::encode);
    }

    public String detokenize(List<Integer> tokens) {
        return client.decode(tokens);
    }

    public void forgetEverything() {
        cache.invalidateAll();
    }

    /** Answers from the cache and questions in total. Two counts, because Caffeine calls "no question yet" a hit rate of 100%. */
    public String cacheHits() {
        var stats = cache.stats();
        return stats.hitCount() + " of " + stats.requestCount();
    }

    // GET /actuator/health shows it as "tokenizerService"
    @Override
    public Health health() {
        try {
            return Health.up()
                    .withDetail("vocabSize", client.health().vocabSize())
                    .withDetail("fromCache", cacheHits())
                    .build();
        } catch (Exception e) {
            return Health.down(e).build();
        }
    }
}
