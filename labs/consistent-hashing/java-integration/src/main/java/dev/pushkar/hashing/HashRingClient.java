package dev.pushkar.hashing;

import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * Thin HTTP client for the Go ring server: add and remove servers, ask where a
 * key belongs.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, so there is no status to check by hand.
 */
public class HashRingClient {

    private final RestClient http;

    public HashRingClient(String baseUrl) {
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Put a server on the ring, or change its address.
     *
     * @param name decides which keys the server gets. Keep it when the server
     *             restarts, also when it comes back with another address
     * @param addr where requests go
     */
    public void addNode(String name, String addr) {
        http.post()
                .uri("/nodes")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("name", name, "addr", addr))
                .retrieve()
                .toBodilessEntity();
    }

    /** Take a server off the ring. Throws when there is none with this name. */
    public void removeNode(String name) {
        http.delete()
                .uri("/nodes/{name}", name)
                .retrieve()
                .toBodilessEntity();
    }

    /** Ask which servers have a key. */
    public Route route(String key) {
        var result = http.get()
                .uri("/route?key={key}", key)
                .retrieve()
                .body(Route.class);

        if (result == null) throw new HashRingException("the ring server sent no answer for key: " + key);
        return result;
    }

    /** How the keys that somebody asked for are spread over the servers. */
    public RingStats stats() {
        var result = http.get()
                .uri("/stats")
                .retrieve()
                .body(RingStats.class);

        if (result == null) throw new HashRingException("the ring server sent no stats");
        return result;
    }

    public HealthStatus health() {
        return http.get()
                .uri("/health")
                .retrieve()
                .body(HealthStatus.class);
    }

    // ── What the server answers ─────────────────────────────────────────────

    public record NodeInfo(String node, String addr) {}

    /**
     * The first server of a key, and the ones with a copy.
     */
    public record Route(String node, String addr, List<NodeInfo> copies) {

        /** All servers with the key, in the order to try them. */
        public List<NodeInfo> all() {
            return Stream.concat(Stream.of(new NodeInfo(node, addr)), copies.stream()).toList();
        }
    }

    /**
     * @param stdDevCV how unequal the load is: the standard deviation as a part
     *                 of the average, 0 is perfectly fair
     */
    public record RingStats(int nodes, int keys, Map<String, Integer> keysPerNode,
                            double stdDevCV, int min, int max) {}

    public record HealthStatus(String status, int nodes) {}

    public static class HashRingException extends RuntimeException {
        public HashRingException(String message) { super(message); }
    }
}
