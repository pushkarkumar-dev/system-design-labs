package dev.pushkar.lsm;

import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.Optional;

/**
 * Thin HTTP client for the Rust LSM server: put, get, delete, health.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx. Only "404, there is no such key" is not an error here.
 */
public class LsmClient {

    private final RestClient http;

    public LsmClient(String baseUrl) {
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Returns when the value is on the disk.
     *
     * <p>When this throws, the value may be stored or not: the answer can get
     * lost on the way. Trying again does no harm, the value stays the same.
     */
    public void put(String key, String value) {
        http.post()
                .uri("/put")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Pair(key, value))
                .retrieve()
                .toBodilessEntity();
    }

    /** Empty when the key was never written, or when it was deleted. */
    public Optional<String> get(String key) {
        try {
            var pair = http.get()
                    .uri("/get?key={key}", key)
                    .retrieve()
                    .body(Pair.class);
            return Optional.ofNullable(pair).map(Pair::value);
        } catch (HttpClientErrorException.NotFound e) {
            return Optional.empty();
        }
    }

    /**
     * The store writes a tombstone for the key. The old value takes up space
     * on the disk until a merge meets both of them.
     */
    public void delete(String key) {
        http.delete()
                .uri("/delete?key={key}", key)
                .retrieve()
                .toBodilessEntity();
    }

    /** Throws when the store takes no more writes (status 503). */
    public HealthStatus health() {
        return http.get()
                .uri("/health")
                .retrieve()
                .body(HealthStatus.class);
    }

    // ── What goes over the wire ─────────────────────────────────────────────

    record Pair(String key, String value) {}

    /** The names of the sorted files, newest first. */
    public record HealthStatus(String status, List<String> files) {}
}
