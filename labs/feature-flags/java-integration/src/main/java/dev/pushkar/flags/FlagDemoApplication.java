package dev.pushkar.flags;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.IntStream;

/**
 * Opens the new checkout for some users, for more, and for nobody.
 *
 * Start the Go server first, in labs/feature-flags:
 *   go run ./cmd/server
 *
 * Then run this, in labs/feature-flags/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class FlagDemoApplication {

    private static User asking = User.UNKNOWN;   // a real application asks Spring Security

    @Bean
    Supplier<User> currentUser() {
        return () -> asking;
    }

    @Service
    static class Checkout {

        @FeatureFlag("new-checkout")
        public String open() {
            return "the new checkout";
        }
    }

    public static void main(String[] args) {
        SpringApplication.run(FlagDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(FlagClient flags, Checkout checkout) {
        return args -> {
            for (int percent : new int[] {10, 50, 0}) {
                flags.edit("new-checkout", "ana", Map.of("on", false, "rules", List.of(Flag.Rule.percent(percent))));
                Thread.sleep(500);   // the change comes to us on the open line
                var count = IntStream.range(0, 1000).filter(i -> open(checkout, "user-" + i)).count();
                System.out.printf("%2d percent: %d of 1000 users. alice: %b, bob: %b%n", percent, count,
                        open(checkout, "alice"), open(checkout, "bob"));
            }
        };
    }

    private static boolean open(Checkout checkout, String user) {
        asking = new User(user, "");
        try {
            return checkout.open() != null;
        } catch (FeatureDisabledException e) {
            return false;
        }
    }
}
