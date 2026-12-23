package dev.pushkar.vm;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.function.IntSupplier;

/**
 * The lab from the side of the JVM. Run it with: mvn spring-boot:run
 */
@SpringBootApplication
public class VmDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(VmDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo() {
        return args -> {
            for (var method : new String[] {"plusDoubled", "factorial", "countdown", "counterWithACopy"}) {
                System.out.println(method);
                Listing.of(Programs.class, method).forEach(line -> System.out.println("  " + line));
            }

            System.out.println("calls that are open at the end of countdown(5): " + Programs.openCalls(5));
            System.out.println("countdown(10000000): " + deepCountdown());
            System.out.println("a lambda with a copy: " + threeCalls(Programs.counterWithACopy()));
            System.out.println("a lambda with a box:  " + threeCalls(Programs.counterWithABox()));
        };
    }

    private static String deepCountdown() {
        try {
            return "" + Programs.countdown(10_000_000);
        } catch (StackOverflowError tooManyFrames) {
            return "StackOverflowError";
        }
    }

    private static String threeCalls(IntSupplier next) {
        return next.getAsInt() + ", " + next.getAsInt() + ", " + next.getAsInt();
    }
}
