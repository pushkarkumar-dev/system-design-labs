package dev.pushkar.eval;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.stream.IntStream;

/**
 * Asks the evaluation server three things and prints the answers.
 *
 * Start the Python server first, in labs/llm-eval:
 *   uvicorn src.server:app --port 8000
 *
 * Then run this, in labs/llm-eval/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class EvalDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(EvalDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(EvalClient client) {
        return args -> {
            if (!client.isHealthy()) {
                System.out.println("No server. Start it with: uvicorn src.server:app --port 8000");
                return;
            }

            System.out.println("Two toy models, a is right 75 times out of 100, b 70 times:");
            for (var version : List.of("v0", "v1", "v2", "v3")) {
                var report = client.evaluate(version);
                System.out.printf("  %s  a %.1f%%  b %.1f%%  %s%n",
                        version, 100 * report.a().share(), 100 * report.b().share(), report.verdict());
            }

            var bars = client.interval(0, 10);
            System.out.printf("0 right of 10 means: between %.0f%% and %.1f%%%n", 100 * bars.low(), 100 * bars.high());

            // Before a release: 200 questions, the old prompt and the new one.
            // The new one is right on 12 more questions, and wrong on 5 that worked before.
            var old = IntStream.range(0, 200).mapToObj(i -> i < 150).toList();
            var next = IntStream.range(0, 200).mapToObj(i -> i < 145 || i >= 150 && i < 162).toList();
            var verdict = client.compare(old, next);
            System.out.printf("New prompt: %+.1f points, between %+.1f and %+.1f: %s%n",
                    100 * verdict.gap(), 100 * verdict.gapLow(), 100 * verdict.gapHigh(), verdict.verdict());
        };
    }
}
