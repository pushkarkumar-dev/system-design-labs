package dev.pushkar.pubsub;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Starts the application as Spring does, and finds a bean or a field that is missing. */
class PubSubApplicationTest {

    @Test
    void an_application_can_subscribe_and_work() throws Exception {
        try (var broker = new FakeBroker()) {
            broker.answer("POST /subscriptions", 201, "{\"name\":\"mail\",\"topic\":\"orders\"}");
            broker.answer("GET /subscriptions/mail/messages?waitSeconds=1", 200,
                    FakeBroker.message("1", "paid", 1), FakeBroker.NOTHING);
            broker.answer("POST /subscriptions/mail/ack", 200, "{\"status\":\"ok\"}");
            new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(PubSubAutoConfiguration.class))
                    .withPropertyValues("pubsub.broker-url=" + broker.url())
                    .run(context -> {
                        context.getBean(PubSubClient.class).subscribe("mail", "orders", Map.of("type", "order"));
                        assertThat(broker.requests.get(0))
                                .contains("\"name\":\"mail\"", "\"topic\":\"orders\"", "\"filter\":{\"type\":\"order\"}");
                        assertThat(context.getBean(Subscriber.class).work("mail", m -> {})).isEqualTo(1);
                    });
        }
    }
}
