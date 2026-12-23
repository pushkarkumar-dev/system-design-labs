package dev.pushkar.rpc;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * A Java application that asks the stock room, which is a Go program.
 *
 * Start the Go server first, in labs/rpc-framework:
 *   go run ./cmd/server
 *
 * Then run this, in labs/rpc-framework/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class RpcDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(RpcDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(StockRoom stock) {
        return args -> {
            System.out.println("tea: " + stock.count("tea"));

            System.out.println("a slow call first, then a quick one, over the same connection:");
            var slow = CompletableFuture.runAsync(() -> say("  everything: ", () -> stock.countAll(Duration.ofSeconds(5))));
            Thread.sleep(100);
            say("  milk: ", () -> stock.count("milk"));
            slow.join();

            say("everything, but we wait only 300 ms: ", () -> stock.countAll(Duration.ofMillis(300)));
            say("shelf 7: ", () -> stock.onShelf(7));
            say("rice: ", () -> stock.count("rice"));
        };
    }

    private interface Question {
        Object ask() throws Exception;
    }

    private static void say(String what, Question question) {
        try {
            System.out.println(what + question.ask());
        } catch (Exception e) {
            System.out.println(what + e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ", " + e.getMessage()));
        }
    }
}
