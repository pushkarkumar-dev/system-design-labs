package dev.pushkar.saga;

import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;

/**
 * Sends orders to the Go coordinator.
 */
public class OrderClient {

    /** One line of the coordinator's log. What does not fit the event is null. */
    public record Event(String what, String step, String receipt, String why, String state) {}

    /** The state is "done", "undone", "needs a person", or "open" while it is still at work. */
    public record Answer(String state, List<Event> events) {}

    private record Order(String id, int price) {}

    private final RestClient http;
    private final int tries;
    private final Duration pause;

    public OrderClient(SagaProperties props) {
        // With the older client, which Spring takes by itself, a lost answer does not come as a
        // ResourceAccessException. With this one it does, and place() can try again.
        var jdk = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(1))
                .build());
        jdk.setReadTimeout(props.timeout());
        this.http = RestClient.builder().baseUrl(props.baseUrl()).requestFactory(jdk).build();
        this.tries = props.tries();
        this.pause = props.pause();
    }

    /**
     * Sends an order and waits until the coordinator is finished with it.
     *
     * <p>When there is no answer, it sends the same order again. The coordinator knows it by its
     * number and does nothing twice. So make the number once, before the first try, and keep it
     * together with the order. A new number would be a new order.
     *
     * @throws ResourceAccessException when there was no answer to any try. Then nobody knows
     *         how the order ended, and it is still safe to send it again later.
     */
    public Answer place(String id, int price) {
        for (int left = tries; ; left--) {
            try {
                return http.post()
                        .uri("/orders")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(new Order(id, price))
                        .retrieve()
                        .body(Answer.class);
            } catch (ResourceAccessException noAnswer) {
                if (left <= 1) throw noAnswer;
                rest(noAnswer);
            }
        }
    }

    /** What the coordinator knows about an order. It changes nothing. */
    public Answer look(String id) {
        return http.get().uri("/orders/{id}", id).retrieve().body(Answer.class);
    }

    private void rest(ResourceAccessException noAnswer) {
        try {
            Thread.sleep(pause.toMillis());
        } catch (InterruptedException stop) {
            Thread.currentThread().interrupt();
            throw noAnswer;
        }
    }
}
