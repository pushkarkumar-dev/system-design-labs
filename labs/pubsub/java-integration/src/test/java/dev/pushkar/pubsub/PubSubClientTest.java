package dev.pushkar.pubsub;

import dev.pushkar.pubsub.PubSubClient.Message;
import dev.pushkar.pubsub.PubSubClient.Stats;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Map;

import static dev.pushkar.pubsub.FakeBroker.NOTHING;
import static dev.pushkar.pubsub.FakeBroker.message;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PubSubClientTest {

    private static final String PULL = "GET /subscriptions/mail/messages?waitSeconds=1";

    private FakeBroker broker;
    private PubSubClient client;

    @BeforeEach
    void start() throws IOException {
        broker = new FakeBroker();
        client = new PubSubClient(broker.url());
    }

    @AfterEach
    void stop() {
        broker.close();
    }

    @Test
    void publishes_with_attributes_and_key() {
        broker.answer("POST /topics/orders/messages", 201, "{\"id\":\"9f\"}");
        assertThat(client.publish("orders", "paid", Map.of("type", "order"), "7")).isEqualTo("9f");
        assertThat(broker.requests).singleElement().asString()
                .contains("\"body\":\"paid\"", "\"attributes\":{\"type\":\"order\"}", "\"key\":\"7\"");
    }

    @Test
    void reads_what_the_broker_gives() {
        broker.answer(PULL, 200, message("9f", "paid", 2));
        broker.answer("GET /subscriptions/mail/stats", 200,
                "{\"open\":1,\"delivered\":2,\"retried\":3,\"dropped\":4,\"dead\":5}");
        assertThat(client.pull("mail", 1))
                .containsExactly(new Message("9f", "orders", "paid", Map.of("type", "order"), "7", 2));
        assertThat(client.stats("mail")).isEqualTo(new Stats(1, 2, 3, 4, 5));
    }

    @Test
    void an_answer_that_comes_too_late_is_false() {
        broker.answer(PULL, 200, message("9f", "paid", 2));
        broker.answer("POST /subscriptions/mail/ack", 410, "too late");
        assertThat(client.ack("mail", client.pull("mail", 1).get(0))).isFalse();
        assertThat(broker.requests).last().asString().contains("\"id\":\"9f\"", "\"try\":2");
    }

    @Test
    void a_subscription_that_does_not_exist_is_an_error() {
        assertThatThrownBy(() -> client.pull("nobody", 1)).isInstanceOf(HttpClientErrorException.NotFound.class);
    }

    @Test
    void a_subscriber_answers_after_the_work() {
        broker.answer(PULL, 200, message("1", "good", 1), message("2", "bad", 1), message("3", "good", 1), NOTHING);
        broker.answer("POST /subscriptions/mail/ack", 200, "{\"status\":\"ok\"}");
        broker.answer("POST /subscriptions/mail/retry", 200, "{\"status\":\"ok\"}");
        var seen = new ArrayList<String>();
        int done = new Subscriber(client, 1).work("mail", m -> {
            seen.add(m.id());
            assertThat(broker.requests).last().asString().startsWith("GET"); // no answer before the work
            if (m.body().equals("bad")) throw new IllegalStateException("failed");
        });
        assertThat(done).isEqualTo(2);
        assertThat(seen).containsExactly("1", "2", "3");
        assertThat(broker.requests).filteredOn(r -> r.contains("/retry")).singleElement().asString()
                .contains("\"id\":\"2\"");
    }

    @Test
    void a_broken_connection_publishes_only_once() {
        broker.answer("POST /topics/orders/messages", FakeBroker.BREAK, "");
        assertThatThrownBy(() -> client.publish("orders", "paid", Map.of(), ""))
                .isInstanceOf(ResourceAccessException.class);
        assertThat(broker.requests).hasSize(1);
    }
}
