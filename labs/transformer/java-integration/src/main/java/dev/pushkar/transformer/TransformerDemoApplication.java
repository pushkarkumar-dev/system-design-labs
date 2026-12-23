package dev.pushkar.transformer;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * Asks the model that you have trained.
 *
 * Train it and start the server first, in labs/transformer:
 *   python src/train.py
 *   python src/server.py
 *
 * Then run this, in labs/transformer/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class TransformerDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TransformerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(TransformerService transformer) {
        return args -> {
            System.out.println("health: " + transformer.health());

            // The same words twice, but two friends have changed places. The model cannot
            // know who ordered what: it can only read it in the text.
            var questions = List.of(
                    "tea for ana. milk for ben. who gets milk?",
                    "tea for ben. milk for ana. who gets milk?",
                    "tea for ana. milk for ben. who gets milk?");

            for (var question : questions) {
                System.out.println(question + " -> " + transformer.complete(question));
            }
            System.out.println("answers from the cache: " + transformer.cacheHits());
        };
    }
}
