package dev.pushkar.pubsub;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.Map;

/**
 * One sender and three subscribers. Then an order whose first message fails.
 *
 * <p>Start the Go server first, in labs/pubsub:
 * <pre>go run ./cmd/server</pre>
 *
 * <p>Then run this, in labs/pubsub/java-integration:
 * <pre>mvn spring-boot:run</pre>
 */
@SpringBootApplication
public class PubSubDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(PubSubDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(PubSubClient client, Subscriber subscriber) {
        return args -> {
            client.subscribe("mail", "orders", Map.of());
            client.subscribe("audit", "orders", Map.of());
            client.subscribe("stock", "orders", Map.of("type", "order")); // no refunds

            for (int i = 0; i < 100; i++) {
                var type = i % 4 == 0 ? "refund" : "order";
                client.publish("orders", type + " " + i, Map.of("type", type), "");
            }
            System.out.println("published 100 messages, and 25 of them are refunds");
            for (var name : List.of("mail", "audit", "stock")) {
                int done = subscriber.work(name, message -> {});
                System.out.printf("%-6s got %3d   the broker says: %s%n", name, done, client.stats(name));
            }

            System.out.println("two messages with the key 7, and the first one fails once:");
            client.publish("orders", "order 7 created", Map.of(), "7");
            client.publish("orders", "order 7 paid", Map.of(), "7");
            subscriber.work("mail", message -> {
                boolean fails = message.body().endsWith("created") && message.number() == 1;
                System.out.printf("  %s, try %d: %s%n", message.body(), message.number(), fails ? "failed" : "done");
                if (fails) throw new IllegalStateException("the mail server is busy");
            });
            subscriber.work("audit", message -> {});
        };
    }
}
