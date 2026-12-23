package dev.pushkar.promptopt;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * Lets every version look for a prompt, then answers a ticket with the last one.
 *
 * Start the Python server first, in labs/prompt-optimization:
 *   uvicorn src.server:app --port 8000
 *
 * Then run this, in labs/prompt-optimization/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class PromptOptDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(PromptOptDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(PromptOptClient client) {
        return args -> {
            if (!client.isHealthy()) {
                System.out.println("No server. Start it with: uvicorn src.server:app --port 8000");
                return;
            }

            PromptOptClient.Prompt prompt = null;
            for (var version : List.of("v0", "v1", "v2", "v3")) {
                var result = client.optimize(version, 30);
                System.out.printf("%s  says %3.0f%%, true score %3.0f%%, %d calls%n",
                        version, 100 * result.says(), 100 * result.truth(), result.calls());
                prompt = result.prompt();
            }

            var ticket = "When do I get the refund for my lamp?";
            var plain = new PromptOptClient.Prompt(prompt.instruction(), List.of());
            System.out.println(ticket);
            System.out.println("  without examples: " + client.answer(plain, ticket));
            System.out.println("  with the prompt of v3: " + client.answer(prompt, ticket));
        };
    }
}
