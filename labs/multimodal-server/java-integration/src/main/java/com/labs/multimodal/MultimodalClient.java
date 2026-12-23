package com.labs.multimodal;

import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.util.Base64;
import java.util.List;
import java.util.Map;

/** Asks the picture server one question about one picture. */
public class MultimodalClient {

    private final RestClient http;

    public MultimodalClient(String baseUrl) {
        // Java asks for HTTP/2 by default. uvicorn does not speak it and then loses the body.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /** The picture travels inside the request, as base64 text in a data URI. */
    public Answer ask(byte[] png, String question, String model) {
        var picture = "data:image/png;base64," + Base64.getEncoder().encodeToString(png);
        var content = List.of(
                Map.of("type", "text", "text", question),
                Map.of("type", "image_url", "image_url", Map.of("url", picture)));
        var request = Map.of("model", model,
                "messages", List.of(Map.of("role", "user", "content", content)));
        var reply = http.post()
                .uri("/v1/chat/completions")
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()      // any status that is not 2xx becomes an exception
                .body(Completion.class);
        return new Answer(reply.choices().get(0).message().content(), reply.usage());
    }

    public record Answer(String text, Usage usage) {}

    public record Usage(int prompt_tokens, int completion_tokens, int places_computed) {}

    record Completion(List<Choice> choices, Usage usage) {}

    record Choice(Message message) {}

    record Message(String content) {}
}
