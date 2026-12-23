package dev.pushkar.vector;

import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.Map;

/**
 * Stores four short texts and asks which ones fit a question.
 *
 * Start the Rust server first, in labs/vector-index:
 *   cargo run --release
 *
 * Then run this, in labs/vector-index/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class VectorDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(VectorDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(VectorStore store) {
        return args -> {
            store.add(List.of(
                    new Document("returns", "You can send a parcel back within 30 days", Map.of()),
                    new Document("shipping", "A parcel takes three days to arrive", Map.of()),
                    new Document("password", "Reset your password on the account page", Map.of()),
                    new Document("invoice", "Your invoice is on the account page", Map.of())));

            ask(store, "how many days until my parcel arrives");
            ask(store, "I forgot my password");

            store.delete(List.of("password"));
            System.out.println("after deleting 'password':");
            ask(store, "I forgot my password");
        };
    }

    private static void ask(VectorStore store, String question) {
        System.out.println(question);
        var found = store.similaritySearch(SearchRequest.builder().query(question).topK(2).build());
        found.forEach(doc -> System.out.printf("  %.2f  %s%n", doc.getScore(), doc.getText()));
    }
}
