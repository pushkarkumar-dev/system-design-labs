package dev.pushkar.speculative;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * Asks for the same text with and without guesses.
 *
 * Start the Python server first, in labs/speculative-decoding:
 *   uvicorn src.server:app --port 8000
 *
 * Then run this, in labs/speculative-decoding/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class SpeculativeDemoApplication {

    private static final List<String> VERSIONS = List.of("v0", "v1", "v2", "v3");

    public static void main(String[] args) {
        SpringApplication.run(SpeculativeDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(SpeculativeClient client) {
        return args -> {
            if (!client.isHealthy()) {
                System.out.println("No server. Start it with: uvicorn src.server:app --port 8000");
                return;
            }

            System.out.println("Temperature 0: every version writes the same words.");
            VERSIONS.forEach(version -> ask(client, version, 0.0));

            System.out.println("Temperature 1: other words, but every text has the same chance.");
            VERSIONS.forEach(version -> ask(client, version, 1.0));

            var stats = client.stats();
            System.out.printf("The server so far: %d tokens with %d calls of the big model, %.2f for each call%n",
                    stats.tokens(), stats.targetCalls(), stats.tokensPerCall());
        };
    }

    private static void ask(SpeculativeClient client, String version, double temperature) {
        var answer = client.generate("the cat", version, temperature, 4);
        System.out.printf("  %s  %2d tokens, %2d calls, %.2fx  %s%n",
                version, answer.tokens(), answer.targetCalls(), answer.speedup(), answer.text());
    }
}
