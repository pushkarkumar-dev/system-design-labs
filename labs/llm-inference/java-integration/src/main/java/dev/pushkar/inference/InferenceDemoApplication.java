package dev.pushkar.inference;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;

/**
 * Six people ask at the same time, and one of them hangs up.
 *
 * Start the engine first, in labs/llm-inference:
 *   python -m src.server
 *
 * Then run this, in labs/llm-inference/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class InferenceDemoApplication {

    private static final List<String> PROMPTS = List.of(
            "Two plus two is", "The cat sat on", "My dog",
            "An apple a day", "If I were a bird,", "To make good coffee, you need");

    public static void main(String[] args) {
        SpringApplication.run(InferenceDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(InferenceClient engine) {
        return args -> {
            System.out.println("One text, word by word:");
            System.out.print("  " + PROMPTS.get(0));
            engine.stream(PROMPTS.get(0)).map(InferenceDemoApplication::oneLine).doOnNext(System.out::print).blockLast();

            System.out.println("\nSix at the same time:");
            var before = engine.stats();
            var pool = Executors.newFixedThreadPool(PROMPTS.size());
            var answers = PROMPTS.stream()
                    .map(prompt -> CompletableFuture.supplyAsync(() -> engine.ask(prompt), pool))
                    .toList();
            for (int i = 0; i < answers.size(); i++) {
                var answer = answers.get(i).join();
                System.out.printf("  first word after %4d ms, the last after %5d ms: %s%s%n",
                        answer.toFirstToken().toMillis(), answer.total().toMillis(),
                        PROMPTS.get(i), oneLine(answer.text()));
            }
            pool.shutdown();
            var after = engine.stats();
            System.out.printf("  %d tokens written in %d passes%n",
                    after.tokensWritten() - before.tokensWritten(), after.passes() - before.passes());

            System.out.println("Somebody hangs up after three words:");
            engine.stream("The train to London").take(3).blockLast();
            while (engine.stats().running() > 0) Thread.sleep(5);
            System.out.printf("  %d tokens written, then the engine stopped%n",
                    engine.stats().tokensWritten() - after.tokensWritten());
        };
    }

    private static String oneLine(String text) {
        return text.replace("\n", " ");
    }
}
