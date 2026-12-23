package dev.pushkar.vector;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.util.List;

/**
 * Talks to the Rust server. It knows ids and vectors, no texts.
 *
 * <p>{@link RestClient} throws on any answer that is not 2xx, for example when
 * a vector has another length than the ones in the index.
 */
public class VectorClient {

    private final RestClient http;

    public VectorClient(VectorProperties props) {
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(props.timeout());
        requests.setReadTimeout(props.timeout());
        this.http = RestClient.builder().baseUrl(props.baseUrl()).requestFactory(requests).build();
    }

    /** Adds a vector or replaces the one with this id. Returns how many there are now. */
    public int add(String id, float[] vector) {
        return post("/add", new AddRequest(id, vector), AddResponse.class).indexSize();
    }

    /** The {@code k} vectors with the most similar direction, the best one first. */
    public List<Found> search(float[] query, int k) {
        return post("/search", new SearchRequest(query, k), SearchResponse.class).results();
    }

    /** Returns how many of the ids were there. */
    public int delete(List<String> ids) {
        return post("/delete", new DeleteRequest(ids), DeleteResponse.class).deleted();
    }

    private <T> T post(String path, Object body, Class<T> answer) {
        return http.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(answer);
    }

    record AddRequest(String id, float[] vector) {}
    /** The server writes {@code index_size}. Without the annotation Jackson misses the number and stops. */
    record AddResponse(@JsonProperty("index_size") int indexSize) {}
    record SearchRequest(float[] query, int k) {}
    record SearchResponse(List<Found> results) {}
    record DeleteRequest(List<String> ids) {}
    record DeleteResponse(int deleted) {}

    /** @param score the cosine: 1 is the same direction, 0 has nothing in common */
    public record Found(String id, double score) {}
}
