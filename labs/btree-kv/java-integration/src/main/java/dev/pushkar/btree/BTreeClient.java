package dev.pushkar.btree;

import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.Optional;

/**
 * Thin HTTP client for the Rust B+tree server.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, so there is no status to check by hand. A record that is too long
 * for the tree is a 400.
 */
public class BTreeClient {

    private final RestClient http;

    public BTreeClient(String baseUrl) {
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Returns when the record is safe on the disk of the server.
     *
     * <p>When this throws, the record may be in the tree or not: the answer can
     * get lost after the write. Doing it again does no harm.
     */
    public void put(String key, String value) {
        http.post()
                .uri("/put")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new KeyValue(key, value))
                .retrieve()
                .toBodilessEntity();
    }

    /** Empty when the key is not in the tree. */
    public Optional<String> get(String key) {
        try {
            var found = http.get()
                    .uri("/get?key={key}", key)
                    .retrieve()
                    .body(KeyValue.class);
            return Optional.ofNullable(found).map(KeyValue::value);
        } catch (HttpClientErrorException.NotFound e) {
            return Optional.empty();
        }
    }

    /** It is no error when the key was not there. */
    public void delete(String key) {
        http.delete()
                .uri("/delete?key={key}", key)
                .retrieve()
                .toBodilessEntity();
    }

    /** All records with start &lt;= key &lt;= end, in the order of their keys. */
    public List<KeyValue> range(String start, String end) {
        var found = http.get()
                .uri("/range?start={start}&end={end}", start, end)
                .retrieve()
                .body(KeyValue[].class);
        return found != null ? List.of(found) : List.of();
    }

    public HealthStatus health() {
        return http.get()
                .uri("/health")
                .retrieve()
                .body(HealthStatus.class);
    }

    // ── What the server reads and answers ───────────────────────────────────

    public record KeyValue(String key, String value) {}

    public record HealthStatus(String status, String engine) {}
}
