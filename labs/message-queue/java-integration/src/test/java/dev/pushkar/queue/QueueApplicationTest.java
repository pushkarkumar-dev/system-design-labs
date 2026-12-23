package dev.pushkar.queue;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

/** Starts the application as Spring does, and finds a bean or a field that is missing. */
class QueueApplicationTest {

    @Test
    void an_application_can_send_and_work() throws Exception {
        try (var server = new FakeServer()) {
            server.twoMessages();
            server.answer("POST /queues", 201, "{\"name\":\"orders\"}");
            new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(QueueAutoConfiguration.class))
                    .withPropertyValues("queue.base-url=" + server.url())
                    .run(context -> {
                        context.getBean(QueueClient.class).create("orders", 2, 3, "orders-dead");
                        assertThat(context.getBean(QueueWorker.class).work("orders", message -> {})).isTrue();
                        assertThat(server.requests.get(0))
                                .startsWith("POST /queues ")
                                .contains("\"name\":\"orders\"", "\"visibilitySeconds\":2",
                                        "\"maxReceives\":3", "\"deadLetters\":\"orders-dead\"");
                    });
        }
    }
}
