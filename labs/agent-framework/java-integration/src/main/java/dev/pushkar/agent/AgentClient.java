package dev.pushkar.agent;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.util.List;
import java.util.Optional;

/**
 * Asks the agent of this lab over HTTP. The loop runs in Python: Java sends a
 * question and gets an answer, or the reason why there is none.
 */
public class AgentClient {

    private final RestClient http;

    public AgentClient(String baseUrl) {
        // Java asks for HTTP/2 first. uvicorn does not speak it, and then it loses the question.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /** One question. The two limits are what a loop around a model always needs. */
    public Answer run(String question, String version, int maxSteps, int maxTokens) {
        return http.post()
                .uri("/run")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Question(question, version, maxSteps, maxTokens))
                .retrieve()
                .body(Answer.class);
    }

    public List<ToolInfo> tools() {
        return http.get()
                .uri("/tools")
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    // The server writes names with underscores. Without the annotations Java would
    // send limits that the server does not know, and nobody would notice.

    record Question(
            String query,
            String version,
            @JsonProperty("max_steps") int maxSteps,
            @JsonProperty("max_tokens") int maxTokens) {}

    /** {@code answer} is null when the run was stopped, and {@code stopped} says why. */
    public record Answer(
            String answer,
            String stopped,
            String version,
            @JsonProperty("model_calls") int modelCalls,
            @JsonProperty("tokens_sent") int tokensSent) {

        public Optional<String> text() {
            return Optional.ofNullable(answer);
        }
    }

    public record ToolInfo(String name, String description) {}
}
