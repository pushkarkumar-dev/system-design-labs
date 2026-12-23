package dev.pushkar.quantizer;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * Sends weights to the quantizer and prints what comes back.
 *
 * Start the Python server first, in labs/model-quantizer:
 *   uvicorn src.server:app --port 8000
 *
 * Then run this, in labs/model-quantizer/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class QuantizerDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(QuantizerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(QuantizerClient client) {
        return args -> {
            if (!client.isHealthy()) {
                System.out.println("No server. Start it with: uvicorn src.server:app --port 8000");
                return;
            }

            var weights = List.of(1.0, 0.01, -0.5);
            var restored = client.quantize(weights, "v0").restored();
            System.out.println("Eight bits turn " + weights + " into " + restored);

            System.out.println("4,096 weights on a bell curve:");
            print(client.compare(0));
            System.out.println("The same, but one weight is 50 times as large as the others:");
            print(client.compare(50));

            // 32 bit scales: 6.4 times smaller, not 8. A model with 70 billion weights:
            for (var row : client.compare(0)) {
                System.out.printf("  %s  %.0f GB for 70 billion weights%n", row.version(), 70 * row.bitsPerWeight() / 8);
            }
        };
    }

    private static void print(List<QuantizerClient.Measured> rows) {
        for (var row : rows) {
            System.out.printf("  %s  %.2f bits for each weight, %.2f times smaller, %.1f%% lost%n",
                    row.version(), row.bitsPerWeight(), row.timesSmaller(), 100 * row.error());
        }
    }
}
