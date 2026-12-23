package dev.pushkar.stream;

import dev.pushkar.stream.StreamProcessorClient.Event;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Nine sales, in the order in which they arrive. Two of them are late.
 *
 * <p>Start the Go server first, in labs/stream-processor:
 * <pre>go run ./cmd/server</pre>
 *
 * <p>Then run this, in labs/stream-processor/java-integration:
 * <pre>mvn spring-boot:run</pre>
 */
@SpringBootApplication
public class StreamDemoApplication {

    static final List<Event> SALES = List.of(
            sale("12:00:10", 10),
            sale("12:00:40", 20),
            sale("12:01:01", 30),
            sale("12:00:58", 40), // 3 seconds behind the one before
            sale("12:01:10", 50),
            sale("12:01:59", 60),
            sale("12:02:10", 70),
            sale("12:00:30", 80), // nearly two minutes behind
            sale("12:03:06", 90));

    private static Event sale(String time, long value) {
        return new Event(Instant.parse("2026-01-01T" + time + "Z"), "shop", value);
    }

    public static void main(String[] args) {
        SpringApplication.run(StreamDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(StreamProcessorClient client) {
        return args -> {
            var minute = Duration.ofMinutes(1);
            client.start("sales", minute, minute, Duration.ofSeconds(5));
            for (var sale : SALES) {
                var answer = client.add("sales", sale);
                System.out.printf("sale at %s, %d   watermark %s%n", clock(sale.time()), sale.value(),
                        clock(answer.watermark()));
                for (var window : answer.ended()) {
                    System.out.printf("    from %s to %s: %d sales, sum %d%n", clock(window.start()),
                            clock(window.end()), window.count(), window.sum());
                }
                if (!answer.late().isEmpty()) System.out.println("    too late, its window is closed");
            }
        };
    }

    private static String clock(Instant time) {
        return time.toString().substring(11, 19);
    }
}
