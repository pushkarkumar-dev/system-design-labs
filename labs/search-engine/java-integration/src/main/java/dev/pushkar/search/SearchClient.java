package dev.pushkar.search;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.util.List;

/**
 * Talks to the Rust server. It stores which words are in which document, not the texts.
 *
 * <p>{@link RestClient} throws on any answer that is not 2xx.
 */
public class SearchClient {

    private final RestClient http;

    /** HTTP/1.1, and a connection that breaks is a ResourceAccessException. */
    public SearchClient(String baseUrl) {
        var line = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(line))
                .build();
    }

    /** Adds a document or replaces the one with this number. It is found at once. */
    public void index(int docId, String text) {
        http.post().uri("/index")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new IndexRequest(docId, text))
                .retrieve()
                .toBodilessEntity();
    }

    public void delete(int docId) {
        http.delete().uri("/doc?id={id}", docId).retrieve().toBodilessEntity();
    }

    /** The documents that have every word of the query, the best one first. */
    public List<Hit> search(String query, int limit) {
        return http.get().uri("/search?q={q}&limit={limit}", query, limit)
                .retrieve()
                .body(SearchResponse.class)
                .results();
    }

    /** Saves the index. What comes after the last commit is lost when the server dies. */
    public Committed commit() {
        return http.post().uri("/commit").retrieve().body(Committed.class);
    }

    /** The server writes {@code doc_id}. Without the annotation Java would send {@code docId}. */
    record IndexRequest(@JsonProperty("doc_id") int docId, String text) {}

    record SearchResponse(List<Hit> results) {}

    public record Hit(@JsonProperty("doc_id") int docId, double score) {}

    public record Committed(int documents, @JsonProperty("file_bytes") long fileBytes) {}
}
