package dev.pushkar.promptopt;

import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.List;

/** Client for the Python server of this lab. */
public class PromptOptClient {

    private final RestClient http;

    public PromptOptClient(String baseUrl) {
        // Java asks for HTTP/2 first. uvicorn does not speak it, and loses the text we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /**
     * Lets one version look for a prompt. Many calls of the model, so do it once
     * and keep the prompt.
     *
     * @param version v0 (no examples), v1 (the first five), v2 (search) or v3 (honest search)
     */
    public Result optimize(String version, int trials) {
        return post("/optimize", new Order(version, trials), Result.class);
    }

    /** The team for one ticket. One call of the model. */
    public String answer(Prompt prompt, String ticket) {
        return post("/answer", new Question(prompt, ticket), Answer.class).team();
    }

    public boolean isHealthy() {
        try {
            var health = http.get().uri("/health").retrieve().body(Health.class);
            return health != null && "ok".equals(health.status());
        } catch (RestClientException e) {
            return false;
        }
    }

    private <T> T post(String path, Object body, Class<T> type) {
        return http.post().uri(path)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(type);
    }

    record Order(String version, int trials) {}

    record Question(Prompt prompt, String ticket) {}

    record Answer(String team) {}

    record Health(String status) {}

    public record Demo(String ticket, String team) {}

    public record Prompt(String instruction, List<Demo> demos) {}

    /**
     * @param says  the score that the version reports
     * @param truth its score on 1,000 tickets that nobody has seen
     */
    public record Result(Prompt prompt, double says, double truth, int trials, int calls) {}
}
