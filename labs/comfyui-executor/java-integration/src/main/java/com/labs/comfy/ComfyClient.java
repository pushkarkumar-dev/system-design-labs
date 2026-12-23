package com.labs.comfy;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/**
 * Sends workflows to the node executor and fetches the pictures.
 *
 * <p>{@link #submit} comes back at once: the server only puts the workflow into its
 * queue. So one thread can submit many workflows and then wait for each of them. More
 * threads would not make it faster, because the server has one GPU and one worker.
 */
public class ComfyClient {

    private final RestClient http;
    private final ComfyProperties props;

    public ComfyClient(ComfyProperties props) {
        // Java asks for HTTP/2 by default. uvicorn does not speak it and then loses the workflow we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.props = props;
        this.http = RestClient.builder()
                .baseUrl(props.baseUrl())
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /** @return the id to ask for. A workflow with a mistake is refused here, with status 400. */
    public String submit(JsonNode workflow) {
        return http.post().uri("/prompt").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("prompt", workflow))
                .retrieve().body(Submitted.class).promptId();
    }

    /** Empty as long as the workflow waits or runs. */
    public Optional<Finished> history(String promptId) {
        var answer = http.get().uri("/history/{id}", promptId)
                .retrieve().body(new ParameterizedTypeReference<Map<String, Finished>>() {});
        return Optional.ofNullable(answer.get(promptId));
    }

    public Finished waitFor(String promptId) throws InterruptedException {
        var end = Instant.now().plus(props.timeout());
        while (Instant.now().isBefore(end)) {
            var finished = history(promptId);
            if (finished.isPresent()) {
                return finished.get().orThrow();
            }
            Thread.sleep(props.pause().toMillis());
        }
        throw new IllegalStateException("not done after " + props.timeout() + ": " + promptId);
    }

    /** The picture as a PNG file. */
    public byte[] picture(Finished.Image image) {
        return http.get()
                .uri("/view?filename={f}&subfolder={s}&type={t}", image.filename(), image.subfolder(), image.type())
                .retrieve().body(byte[].class);
    }

    private record Submitted(@JsonProperty("prompt_id") String promptId) {}
}
