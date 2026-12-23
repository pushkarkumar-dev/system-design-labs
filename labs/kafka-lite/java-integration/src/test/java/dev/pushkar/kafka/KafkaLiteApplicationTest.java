package dev.pushkar.kafka;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

/** Starts the application as Spring does, and finds a bean or a field that is missing. */
class KafkaLiteApplicationTest {

    @Test
    void an_application_can_send_and_read() throws Exception {
        try (var broker = new FakeBroker()) {
            broker.answers.put("/produce", "{\"topic\":\"orders\",\"partition\":0,\"offset\":41}");
            broker.member("java-1", 41);
            broker.messages(41, "{\"offset\":41,\"payload\":\"paid 40\"}");

            new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(KafkaLiteAutoConfiguration.class))
                    .withPropertyValues("kafka-lite.base-url=" + broker.url(), "kafka-lite.group-id=mail")
                    .run(context -> {
                        var sent = context.getBean(KafkaLiteProducer.class).send("orders", "paid 40");
                        assertThat(sent.offset()).isEqualTo(41);
                        assertThat(context.getBean(KafkaLiteConsumer.class).poll(10))
                                .containsExactly(new KafkaLiteConsumer.ConsumedMessage(0, 41, "paid 40"));
                    });
        }
    }
}
