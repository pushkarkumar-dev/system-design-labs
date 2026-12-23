package dev.pushkar.cicd;

import dev.pushkar.cicd.Pipeline.Step;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.Map;

/**
 * Sends four pushes of a small shop to the runner. The first builds everything, the second nothing, the third only
 * what the change can reach, and the fourth never reaches the site.
 *
 * Start the Go runner first, in labs/cicd-engine:
 *   go run ./cmd/runner serve
 *
 * Then run this, in labs/cicd-engine/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class CicdDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(CicdDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(CicdClient runner) {
        return args -> {
            print("the first push", runner.run(shop("price=250", "teal")));
            print("nothing has changed", runner.run(shop("price=250", "teal")));
            print("another color", runner.run(shop("price=250", "coral")));
            print("a wrong price", runner.run(shop("price=25", "coral")));
        };
    }

    private static Pipeline shop(String prices, String color) {
        return new Pipeline("shop", List.of(
                new Step("prices", "cat prices.txt", Map.of("prices.txt", prices + "\n")),
                new Step("styles", "cat shop.css", Map.of("shop.css", "h1 { color: " + color + "; }\n")),
                new Step("test", "grep -x price=250 needs/prices || { echo 'bread costs 250' >&2; exit 1; }", Map.of(),
                        "prices"),
                new Step("site", "cat needs/*", Map.of(), "test", "styles")));
    }

    private static void print(String push, Report report) {
        System.out.printf("%n%s: %s%n", push, report.status());
        for (var step : report.steps()) {
            var how = step.cached() ? "from the cache" : step.status().equals("passed") ? "ran" : step.status();
            System.out.printf("  %-7s %-15s %s%n", step.step(), how, step.log() == null ? "" : step.log().strip());
        }
    }
}
