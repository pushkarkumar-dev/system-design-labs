package dev.pushkar.pubsub;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

/** Talks to the Go broker, as {@code SnsTemplate} talks to SNS. */
public class PubSubClient {

    private final RestClient http;

    public PubSubClient(String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /**
     * Makes a subscription, or finds the one that is there with these settings.
     *
     * @param filter attributes that a message must have. Empty means: all messages
     */
    public void subscribe(String name, String topic, Map<String, String> filter) {
        post(Map.of("name", name, "topic", topic, "filter", filter), "/subscriptions")
                .toBodilessEntity();
    }

    /** @param key messages with the same key are delivered in their order */
    public String publish(String topic, String body, Map<String, String> attributes, String key) {
        return post(Map.of("body", body, "attributes", attributes, "key", key), "/topics/{topic}/messages", topic)
                .body(Published.class).id();
    }

    /** The next message, or none. The broker waits so long for one. */
    public List<Message> pull(String subscription, int waitSeconds) {
        return http.get()
                .uri("/subscriptions/{name}/messages?waitSeconds={wait}", subscription, waitSeconds)
                .retrieve().body(Messages.class).messages();
    }

    /** It is done. False means: too late, the broker has given it out again. */
    public boolean ack(String subscription, Message message) {
        return reply(message, "/subscriptions/{name}/ack", subscription);
    }

    /** It failed. The broker gives it out again after a pause. */
    public boolean retry(String subscription, Message message) {
        return reply(message, "/subscriptions/{name}/retry", subscription);
    }

    public Stats stats(String subscription) {
        return http.get().uri("/subscriptions/{name}/stats", subscription).retrieve().body(Stats.class);
    }

    private boolean reply(Message message, String path, String subscription) {
        return post(Map.of("id", message.id(), "try", message.number()), path, subscription)
                .onStatus(HttpStatus.GONE::equals, (request, response) -> {})
                .toBodilessEntity().getStatusCode().is2xxSuccessful();
    }

    private RestClient.ResponseSpec post(Map<String, ?> body, String path, Object... names) {
        return http.post().uri(path, names).contentType(MediaType.APPLICATION_JSON).body(body).retrieve();
    }

    /** @param number which try this is. "try" is a word that Java keeps for itself. */
    public record Message(String id, String topic, String body, Map<String, String> attributes, String key,
                          @JsonProperty("try") Integer number) {
        public Message {
            if (number == null) number = 0;   // v0 and v1 do not count, and send no number
        }
    }

    public record Stats(int open, int delivered, int retried, int dropped, int dead) {}

    // What the server answers
    record Published(String id) {}
    record Messages(List<Message> messages) {}
}
