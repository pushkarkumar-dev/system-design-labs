package dev.pushkar.regex;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.regex.Pattern;

/**
 * The attack from the lab against {@code java.util.regex}.
 * Run it with: mvn spring-boot:run
 */
@SpringBootApplication
public class RegexDemoApplication {

    /** All three take any number of a's, and nothing else. */
    static final String[] PATTERNS = {"^(a+)+$", "^((a+)+)+$", "^(a|aa)+$"};

    public static void main(String[] args) {
        SpringApplication.run(RegexDemoApplication.class, args);
    }

    /** How often the search reads a character of n a's and a b. */
    static long reads(String pattern, int n) {
        var text = new CountedText("a".repeat(n) + "b", Long.MAX_VALUE);
        Pattern.compile(pattern).matcher(text).find();
        return text.reads();
    }

    @Bean
    CommandLineRunner demo(SafeRegex safe) {
        return args -> {
            System.out.println("How often java.util.regex reads a character of n a's and a b");
            System.out.printf("%-14s%10s%10s%10s%10s%n", "", "n = 10", "n = 11", "n = 12", "n = 16");
            for (var pattern : PATTERNS) {
                System.out.printf("%-14s%10d%10d%10d%10d%n", pattern,
                        reads(pattern, 10), reads(pattern, 11), reads(pattern, 12), reads(pattern, 16));
            }

            System.out.println("With a limit:");
            for (var text : new String[] {"a".repeat(60), "a".repeat(60) + "b"}) {
                for (var pattern : PATTERNS) {
                    System.out.printf("%-14s in a^60%-3s %s%n", pattern,
                            text.endsWith("b") ? "b" : "", safe.find(Pattern.compile(pattern), text));
                }
            }
        };
    }
}
