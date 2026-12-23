package dev.pushkar.raft;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * One node of the cluster, over HTTP. It wraps the routes of
 * {@code labs/raft/cmd/server/main.go}.
 *
 * <p>For writes use {@link RaftClusterService}: it finds the node that leads.
 */
public class RaftClient {

    /** What a node says about itself. {@code leader} is 0 when it knows of none. */
    public record NodeState(
            int id,
            String state,
            int term,
            int leader,
            int commitIndex,
            int lastIndex,
            int logLen,
            boolean isLeader) {}

    public record LogEntry(int index, int term, String command) {}

    /**
     * The answer to a command. There are three kinds:
     * <ul>
     *   <li>{@code committed}: most nodes have it. It will not go away.</li>
     *   <li>{@link #refused()}: nothing has happened. Ask another node.</li>
     *   <li>anything else: unknown. It may still be carried out, or never.</li>
     * </ul>
     * {@code leader} is null when the node does not name one.
     */
    public record CommandResult(boolean committed, int nodeId, String value, Integer leader, String error) {
        public boolean refused() {
            return "not the leader".equals(error) || "this node is off".equals(error);
        }
    }

    private final RestClient http;
    private final String baseUrl;

    /** @param timeout how long to wait for an answer, at most */
    public RaftClient(String baseUrl, Duration timeout) {
        this.baseUrl = baseUrl;
        // The HTTP client of the JDK: when the connection breaks, or the answer
        // stops in the middle, that comes as a ResourceAccessException.
        var requests = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(1)).build());
        requests.setReadTimeout(timeout);
        this.http = RestClient.builder().baseUrl(baseUrl).requestFactory(requests).build();
    }

    public String baseUrl() { return baseUrl; }

    public NodeState getState() {
        return http.get().uri("/state").retrieve().body(NodeState.class);
    }

    /** The entries that this node keeps after its last snapshot. */
    public List<LogEntry> getLog() {
        return http.get().uri("/log").retrieve().body(new ParameterizedTypeReference<>() {});
    }

    /**
     * Gives a command to this node and waits until most nodes have it.
     *
     * <p>An error status is not an exception here. The server always says in
     * the body what has happened, and the caller has to look at it.
     */
    public CommandResult submitCommand(String command) {
        return http.post()
                .uri("/command")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("cmd", command))
                .retrieve()
                .onStatus(HttpStatusCode::isError, (request, response) -> {})
                .body(CommandResult.class);
    }

    // ── Only the server of this lab can do these ──────────────────────────────

    /** Switches the node off. Its memory is gone, its disk stays. */
    public void stop() {
        http.post().uri("/stop").retrieve().toBodilessEntity();
    }

    public void start() {
        http.post().uri("/start").retrieve().toBodilessEntity();
    }
}
