package dev.pushkar.rag;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** The calls of the Python server, src/server.py. */
public class RagClient {

    public record Passage(int document, String text, double score) {}
    public record Found(String version, List<Passage> passages) {}
    public record Added(@JsonProperty("passages_added") int added, int passages) {}

    private record Documents(List<String> documents) {}
    private record Question(String question, String version, @JsonProperty("top_k") int topK) {}

    private final RestClient http;

    public RagClient(String serverUrl) {
        var client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1) // the Python server has no HTTP/2
                .connectTimeout(Duration.ofSeconds(2))
                .build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(120));
        this.http = RestClient.builder().baseUrl(serverUrl).requestFactory(factory).build();
    }

    public Added ingest(List<String> documents) {
        var body = new Documents(documents);
        return http.post().uri("/ingest").body(body).retrieve().body(Added.class);
    }

    public Found search(String question, String version, int topK) {
        var body = new Question(question, version, topK);
        return http.post().uri("/search").body(body).retrieve().body(Found.class);
    }
}
