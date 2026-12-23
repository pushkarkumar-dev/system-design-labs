package dev.pushkar.docdb;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Thin HTTP client for the Rust document database. A document is a {@link Map}.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx. Only "404, there is no such document" is not an error here.
 */
public class DocumentDbClient {

    private static final ParameterizedTypeReference<Map<String, Object>> DOCUMENT =
            new ParameterizedTypeReference<>() {};

    private final RestClient http;

    public DocumentDbClient(String baseUrl) {
        // HTTP/1.1 is what the server speaks. A broken connection is then an exception.
        var jdk = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .requestFactory(new JdkClientHttpRequestFactory(jdk))
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Stores a new document and returns its id.
     *
     * <p>When this throws, the document may be stored or not: the answer can get
     * lost on the way. Trying again can store it twice.
     */
    public long insert(String collection, Map<String, Object> document) {
        return post("/collections/{collection}/docs", collection, document).body(Inserted.class).id();
    }

    public Optional<Map<String, Object>> get(String collection, long id) {
        try {
            return Optional.ofNullable(http.get()
                    .uri("/collections/{collection}/docs/{id}", collection, id)
                    .retrieve()
                    .body(DOCUMENT));
        } catch (HttpClientErrorException.NotFound e) {
            return Optional.empty();
        }
    }

    /** False when there is no document with this id. */
    public boolean replace(String collection, long id, Map<String, Object> document) {
        try {
            http.put()
                    .uri("/collections/{collection}/docs/{id}", collection, id)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(document)
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (HttpClientErrorException.NotFound e) {
            return false;
        }
    }

    /** The documents that have all these values. An empty filter finds all documents. */
    public Found find(String collection, Map<String, Object> filter) {
        return post("/collections/{collection}/find", collection, Map.of("filter", filter)).body(Found.class);
    }

    /** From now on, a find by this field reads only the documents that fit. */
    public void createIndex(String collection, String field) {
        post("/collections/{collection}/indexes", collection, Map.of("field", field)).toBodilessEntity();
    }

    private RestClient.ResponseSpec post(String path, String collection, Map<String, Object> body) {
        return http.post()
                .uri(path, collection)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve();
    }

    // ── What comes back over the wire ───────────────────────────────────────

    record Inserted(long id) {}

    /**
     * @param read  how many documents the database had to read for this answer
     * @param index the field whose index helped, or null
     */
    public record Found(List<Map<String, Object>> documents, int read, String index) {}
}
