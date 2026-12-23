package dev.pushkar.crdt;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.UUID;

/**
 * Two phones in Java that meet at the Go server.
 *
 * Start the Go server first, in labs/crdt:
 *   go run ./cmd/server
 *
 * Then run this, in labs/crdt/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class CrdtDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(CrdtDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(ShoppingList ana, ListClient server) {
        return args -> {
            var ben = new ShoppingList("ben-" + UUID.randomUUID());

            ana.add("milk");
            if (!server.sync(ana)) {
                System.out.println("the server is away. Ana's list still works: " + ana.items());
                return;
            }
            server.sync(ben);
            show("Ana adds milk, both sync", ana, ben);

            ana.remove("milk");
            ben.add("milk");
            ben.add("eggs");
            show("offline: Ana removes milk, Ben adds milk again and eggs", ana, ben);

            server.sync(ana);
            server.sync(ben);
            server.sync(ana);
            show("both sync", ana, ben);
        };
    }

    private static void show(String what, ShoppingList ana, ShoppingList ben) {
        System.out.printf("%-56s ana: %s  ben: %s%n", what, ana.items(), ben.items());
    }
}
