package dev.pushkar.saga;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.ResourceAccessException;

import java.util.UUID;

/**
 * A web shop that leaves the hard part to the Go coordinator.
 *
 * Start the shops and the coordinator first, in labs/saga:
 *   go run ./cmd/shops
 *   go run ./cmd/server
 *
 * Then run this, in labs/saga/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class SagaDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(SagaDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(OrderClient orders) {
        return args -> {
            var first = "order-" + UUID.randomUUID();
            var second = "order-" + UUID.randomUUID();
            try {
                show("an order for 40", orders.place(first, 40));
                show("the same order again. Nothing happens twice", orders.place(first, 40));
                show("an order for 500. That is too much for the card", orders.place(second, 500));
            } catch (ResourceAccessException away) {
                System.out.println("the coordinator is away. Send the same order again later: " + first);
            }
        };
    }

    private static void show(String what, OrderClient.Answer answer) {
        System.out.printf("%n%s: %s%n", what, answer.state());
        for (var event : answer.events()) {
            System.out.printf("  %-7s %-7s %s%n", event.what(), text(event.step()),
                    text(event.receipt()) + text(event.why()) + text(event.state()));
        }
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }
}
