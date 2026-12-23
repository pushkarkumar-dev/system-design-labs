package dev.pushkar.graph;

import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Talks to the Rust server.
 *
 * <p>Values go into a query as parameters ({@code $name}), as with the driver of Neo4j. A value that
 * is glued into the text could end the pattern and change the question.
 */
public class GraphClient {

    private final RestClient http;

    public GraphClient(String baseUrl) {
        this.http = RestClient.builder().baseUrl(baseUrl)
                .defaultStatusHandler(HttpStatusCode::isError, (request, response) -> {
                    throw new GraphException(new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8));
                })
                .build();
    }

    /** Returns the number of the new node. */
    public int addNode(String label, Map<String, Object> properties) {
        return post("/nodes", Map.of("labels", List.of(label), "properties", properties), Added.class).id();
    }

    /** Returns the number of the new edge. Both nodes have to be there. */
    public int addEdge(int from, int to, String type, Map<String, Object> properties) {
        return post("/edges", Map.of("from", from, "to", to, "type", type, "properties", properties), Added.class).id();
    }

    public void createIndex(String label, String property) {
        post("/indexes", Map.of("label", label, "property", property), Void.class);
    }

    public Result query(String query, Map<String, Object> parameters) {
        return post("/query", Map.of("query", query, "parameters", parameters), Result.class);
    }

    /** The way with the smallest sum of the property {@code cost}, or nothing if there is none. */
    public Optional<Way> cheapest(int from, int to, String type, String cost) {
        var found = http.get()
                .uri("/cheapest?from={from}&to={to}&type={type}&cost={cost}", from, to, type, cost)
                .retrieve()
                .body(Found.class);
        return Optional.ofNullable(found.way());
    }

    private <T> T post(String path, Map<String, Object> body, Class<T> type) {
        return http.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(type);
    }

    record Added(int id) {}

    record Found(Way way) {}

    /** @param looked how many nodes and edges the server had to look at */
    public record Result(List<String> columns, List<List<Object>> rows, Looked looked) {}

    public record Looked(int nodes, int edges) {}

    public record Way(double cost, List<Integer> nodes, List<Integer> edges) {}

    /** The server refused the request. The message says why. */
    public static class GraphException extends RuntimeException {
        public GraphException(String message) { super(message); }
    }
}
