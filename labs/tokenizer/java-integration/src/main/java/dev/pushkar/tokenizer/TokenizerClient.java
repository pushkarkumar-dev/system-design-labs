package dev.pushkar.tokenizer;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;

/**
 * Thin HTTP client for the Python tokenizer server.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, so there is no status to check by hand.
 */
public class TokenizerClient {

    private final RestClient http;

    public TokenizerClient(String baseUrl) {
        // Java asks for HTTP/2 by default. uvicorn does not speak it and then loses the text we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    public TokenizeResult encode(String text) {
        return http.post()
                .uri("/encode")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("text", text))
                .retrieve()
                .body(TokenizeResult.class);
    }

    public String decode(List<Integer> tokens) {
        return http.post()
                .uri("/decode")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("tokens", tokens))
                .retrieve()
                .body(DecodeResponse.class)
                .text();
    }

    public HealthStatus health() {
        return http.get().uri("/health").retrieve().body(HealthStatus.class);
    }

    /** The file with the vocabulary and the rules, for {@link LocalTokenizer}. */
    public byte[] tokenizerJson() {
        return http.get().uri("/tokenizer.json").retrieve().body(byte[].class);
    }

    // ── What the server answers ─────────────────────────────────────────────

    public record TokenizeResult(List<Integer> tokens,
                                 @JsonProperty("token_strings") List<String> tokenStrings) {}

    record DecodeResponse(String text) {}

    public record HealthStatus(String status, @JsonProperty("vocab_size") int vocabSize) {}
}
