package dev.pushkar.gossip;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.Map;

/**
 * Thin HTTP client for one gossip node, written in Go.
 *
 * <p>The node runs next to this application, on the same machine. So the
 * application does not take part in the gossip itself. It only asks its
 * neighbour: who is in the cluster?
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, so there is no status to check by hand.
 */
public class GossipClient {

    private final RestClient http;

    public GossipClient(String baseUrl) {
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /** The list of the node: everybody that it has ever heard of. */
    public List<Member> getMembers() {
        var members = http.get()
                .uri("/members")
                .retrieve()
                .body(new ParameterizedTypeReference<List<Member>>() {});
        return members != null ? members : List.of();
    }

    /** Tell the node about another one. That is enough to connect two clusters. */
    public void joinCluster(String addr) {
        http.post()
                .uri("/join")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("addr", addr))
                .retrieve()
                .toBodilessEntity();
    }

    /** What the node has sent so far. */
    public ClusterStats getStats() {
        return http.get()
                .uri("/stats")
                .retrieve()
                .body(ClusterStats.class);
    }

    // ── What the node answers ───────────────────────────────────────────────

    public enum Status {
        @JsonProperty("alive") ALIVE,
        /** Does not answer, but may still object. */
        @JsonProperty("suspect") SUSPECT,
        @JsonProperty("dead") DEAD
    }

    /**
     * @param addr        UDP address of the member, also its name
     * @param incarnation how often the member has objected to being called dead
     */
    public record Member(String addr, Status status, long incarnation) {}

    /**
     * @param sendErrors messages that the system refused. In a big cluster that
     *                   happens in v0 to v2: the list is too long for a packet
     */
    public record ClusterStats(String selfAddr, String version, long messagesSent,
                               long bytesSent, long sendErrors, int memberCount) {}
}
