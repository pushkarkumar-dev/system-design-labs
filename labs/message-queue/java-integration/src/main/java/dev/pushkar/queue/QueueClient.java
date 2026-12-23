package dev.pushkar.queue;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

/** Talks to the Go server, as {@code SqsTemplate} talks to SQS. */
public class QueueClient {

    private final RestClient http;

    public QueueClient(String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /** Makes a queue. If it is there already with these settings, nothing happens. */
    public void create(String queue, int visibilitySeconds, int maxReceives, String deadLetters) {
        http.post()
                .uri("/queues")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("name", queue, "visibilitySeconds", visibilitySeconds,
                        "maxReceives", maxReceives, "deadLetters", deadLetters))
                .retrieve()
                .toBodilessEntity();
    }

    public String send(String queue, String body) {
        return send(queue, body, "", "");
    }

    /**
     * @param group messages of one group are handled in their order
     * @param key   the same key within five minutes is the same message, so a
     *              sender that got no answer can simply send again
     */
    public String send(String queue, String body, String group, String key) {
        return http.post()
                .uri("/queues/{queue}/messages", queue)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("body", body, "group", group, "key", key))
                .retrieve()
                .body(Sent.class).id();
    }

    /** Up to 10 messages. If there is none, the server waits for one. */
    public List<Message> receive(String queue, int max, int waitSeconds) {
        return http.get()
                .uri("/queues/{queue}/messages?max={max}&waitSeconds={wait}", queue, max, waitSeconds)
                .retrieve()
                .body(Received.class).messages();
    }

    /** The job is done. False means: too late, somebody else has the message. */
    public boolean delete(String queue, String receipt) {
        return http.delete()
                .uri("/queues/{queue}/messages/{receipt}", queue, receipt)
                .retrieve()
                .onStatus(HttpStatus.GONE::equals, (request, response) -> {})
                .toBodilessEntity()
                .getStatusCode().is2xxSuccessful();
    }

    public record Message(String id, String body, String group, String receipt, int receives) {}

    // What the server answers
    record Sent(String id) {}
    record Received(List<Message> messages) {}
}
