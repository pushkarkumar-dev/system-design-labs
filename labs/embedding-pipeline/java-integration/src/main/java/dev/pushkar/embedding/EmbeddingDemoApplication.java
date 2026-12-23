package dev.pushkar.embedding;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Start the Python server first, from labs/embedding-pipeline:  python -m uvicorn src.server:app --port 8000
 * Then, from labs/embedding-pipeline/java-integration:          mvn -q spring-boot:run
 */
@SpringBootApplication
public class EmbeddingDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(EmbeddingDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(EmbeddingClient index) {
        return args -> {
            index.add("dog", "A puppy plays on the grass.");
            index.add("train", "The train leaves at noon.");
            index.add("bread", "Bake the bread for an hour.");
            index.add("server", "The server ran out of memory.");
            for (var question : new String[] {"Where is my dog?", "The machine crashed."}) {
                System.out.println(question + " -> " + index.search(question, 2));
            }
        };
    }
}
