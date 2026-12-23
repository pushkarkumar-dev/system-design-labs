package dev.pushkar.lora;

import dev.pushkar.lora.LoraInferenceClient.Sample;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Trains two customers, then asks both at the same time.
 *
 * Start the server first, in labs/lora-finetune:
 *   python -m src.server --port 8000
 *
 * Then run this, in labs/lora-finetune/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class LoraDemoApplication {

    private static final String QUESTION = "where is my order?";

    public static void main(String[] args) {
        SpringApplication.run(LoraDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(LoraInferenceClient lora) {
        return args -> {
            System.out.println("the plain model: " + lora.generate("plain", QUESTION));

            for (var voice : List.of(
                    List.of("harbour", "arr, she sails at dawn, matey."),
                    List.of("manor", "good day, your parcel travels with great care."))) {
                var trained = lora.train(voice.get(0), List.of(new Sample(QUESTION, voice.get(1))));
                System.out.printf("trained %s: %,d numbers beside %,d frozen ones, loss %.2f -> %.4f%n",
                        trained.customer(), trained.trainedNumbers(), trained.frozenNumbers(),
                        trained.firstLoss(), trained.lastLoss());
            }

            var harbour = CompletableFuture.supplyAsync(() -> lora.generate("harbour", QUESTION));
            var manor = CompletableFuture.supplyAsync(() -> lora.generate("manor", QUESTION));
            System.out.println("harbour: " + harbour.join());
            System.out.println("manor:   " + manor.join());

            var stats = lora.stats();
            System.out.printf("%d words in %d passes, at most %d customers together%n",
                    stats.words(), stats.passes(), stats.mostTogether());
        };
    }
}
