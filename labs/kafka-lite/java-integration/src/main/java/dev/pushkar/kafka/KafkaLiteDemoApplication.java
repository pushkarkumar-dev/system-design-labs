package dev.pushkar.kafka;

import dev.pushkar.kafka.KafkaLiteConsumer.ConsumedMessage;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * A reader that crashes before it has saved its place, and what the next one gets.
 *
 * <p>Start the Go server first, in labs/kafka-lite:
 * <pre>go run ./cmd/server</pre>
 *
 * <p>Then run this, in labs/kafka-lite/java-integration:
 * <pre>mvn spring-boot:run</pre>
 */
@SpringBootApplication
public class KafkaLiteDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(KafkaLiteDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(KafkaLiteProducer producer, KafkaLiteConsumer first, KafkaLiteProperties props) {
        return args -> {
            long from = producer.send(props.topic(), "order 0").offset();
            for (int i = 1; i < 120; i++) {
                producer.send(props.topic(), "order " + i);
            }
            System.out.printf("sent 120 messages, numbers %d to %d%n", from, from + 119);

            System.out.println("reader 1 gets    " + range(first.poll(100)) + " and saves its place");
            first.commit();
            System.out.println("reader 1 gets    " + range(first.poll(100)) + " and crashes before it saves");

            System.out.println("nobody reads until the group has missed its heartbeat for 3 seconds …");
            Thread.sleep(3_500);

            var second = new KafkaLiteConsumer(props.baseUrl(), props.groupId(), props.topic());
            System.out.println("reader 2 gets    " + range(second.poll(100)) + ": these came twice");
            second.commit();

            var other = new KafkaLiteConsumer(props.baseUrl(), props.groupId() + "-statistics", props.topic());
            System.out.println("another group    " + range(other.poll(1000)) + ": it has a place of its own");
        };
    }

    private static String range(List<ConsumedMessage> messages) {
        if (messages.isEmpty()) return "nothing";
        return messages.get(0).offset() + " to " + messages.get(messages.size() - 1).offset();
    }
}
