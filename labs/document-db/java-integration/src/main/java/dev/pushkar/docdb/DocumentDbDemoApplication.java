package dev.pushkar.docdb;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.Map;

/**
 * Stores 100 users and looks for one of them, without an index and with one.
 *
 * Start the Rust server first, in labs/document-db:
 *   cargo run --release -- --dir demo-data
 *
 * Then run this, in labs/document-db/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class DocumentDbDemoApplication {

    record User(String email, String city, Integer age) {}

    public static void main(String[] args) {
        SpringApplication.run(DocumentDbDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(DocumentDbTemplate template, DocumentDbClient client) {
        return args -> {
            // A collection of its own for every run, so an old index does not help.
            var users = "users-" + System.currentTimeMillis();
            long id = 0;
            for (int i = 0; i < 100; i++) {
                id = template.insert(users, new User("user" + i + "@example.com", "city " + i % 5, 20 + i % 40));
            }
            System.out.println("user " + id + ": " + template.findById(users, id, User.class).orElseThrow());

            Map<String, Object> filter = Map.of("email", "user42@example.com");
            print("without an index", client.find(users, filter));
            client.createIndex(users, "email");
            print("with an index   ", client.find(users, filter));

            // Another shape in the same collection. The age is missing, the tags are new.
            client.insert(users, Map.of("email", "ana@example.com", "tags", List.of("new", 7)));
            System.out.println(template.find(users, Map.of("email", "ana@example.com"), User.class));
        };
    }

    private static void print(String when, DocumentDbClient.Found found) {
        System.out.println(when + ": " + found.documents().size() + " found, " + found.read() + " read");
    }
}
