package dev.pushkar.speculative;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;

/**
 * Client for the Python server of this lab.
 *
 * <p>Whether the server guesses ahead or not is its own business: the request and
 * the answer look the same, and every text has the same chance. That is why a real
 * server can switch speculative decoding on without telling anybody.
 */
public class SpeculativeClient {

    private final RestClient http;
    private final int maxTokens;

    public SpeculativeClient(SpeculativeProperties props) {
        this.maxTokens = props.maxTokens();
        // Java asks for HTTP/2 first. uvicorn does not speak it, and loses the text we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(props.baseUrl())
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /** @param version v0 (no guesses), v1 (always 5), v2 (as many as pay) or v3 (a tree) */
    public Answer generate(String prompt, String version, double temperature, int seed) {
        return http.post()
                .uri("/generate")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Question(prompt, version, maxTokens, temperature, seed))
                .retrieve()
                .body(Answer.class);
    }

    public Stats stats() {
        return http.get().uri("/stats").retrieve().body(Stats.class);
    }

    public boolean isHealthy() {
        try {
            var health = http.get().uri("/health").retrieve().body(Health.class);
            return health != null && "ok".equals(health.status());
        } catch (RestClientException e) {
            return false;
        }
    }

    // The server writes max_tokens, not maxTokens. Without the annotation it would
    // ignore the field, and Jackson would miss target_calls in the answer and stop.

    record Question(String prompt, String version, @JsonProperty("max_tokens") int maxTokens,
                    double temperature, int seed) {}

    public record Answer(String text, int tokens,
                         @JsonProperty("target_calls") int targetCalls,
                         @JsonProperty("draft_calls") int draftCalls,
                         int guessed, int kept, double speedup) {}

    public record Stats(int requests, int tokens,
                        @JsonProperty("target_calls") int targetCalls,
                        @JsonProperty("tokens_per_call") double tokensPerCall) {}

    record Health(String status) {}
}
