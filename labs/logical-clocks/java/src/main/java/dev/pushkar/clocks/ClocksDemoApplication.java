package dev.pushkar.clocks;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

/**
 * A Java machine with a clock that is five seconds fast talks to a Go machine.
 *
 * Start the Go server first, in labs/logical-clocks:
 *   go run ./cmd/server
 *
 * Then run this, in labs/logical-clocks/java:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class ClocksDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(ClocksDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(GoMachine go, CausalEventLog log) {
        return args -> {
            var java = new Machine("java", () -> System.currentTimeMillis() + 5_000, log);
            try {
                var question = java.say("lunch?");
                var answer = go.send(question);
                java.hear(answer);
                var next = java.say("see you there");

                System.out.println("the answer is later than the question:");
                System.out.printf("  wall clock  %b%n", question.wall() < answer.wall());
                System.out.printf("  lamport     %b  (%d < %d)%n",
                        question.lamport() < answer.lamport(), question.lamport(), answer.lamport());
                System.out.printf("  vector      %b  (%s < %s)%n",
                        VectorClock.happensBefore(question.vector(), answer.vector()), question.vector(), answer.vector());
                System.out.printf("  hybrid      %b  (counter %d < %d)%n",
                        question.hybrid().isLessThan(answer.hybrid()), question.hybrid().counter(), answer.hybrid().counter());
                System.out.println("the next line in Java is later than the answer: "
                        + answer.hybrid().isLessThan(next.hybrid()));

                System.out.println("the log:");
                log.getEventsInCausalOrder().forEach(e -> System.out.println("  " + e.nodeId() + ": " + e.payload()));
            } catch (ResourceAccessException e) {
                System.out.println("the Go server does not answer. Start it with: go run ./cmd/server");
                return;
            }

            var fast = new Machine("java-fast", () -> System.currentTimeMillis() + 3_600_000, log);
            try {
                go.send(fast.say("I am an hour ahead"));
            } catch (HttpClientErrorException.Conflict e) {
                System.out.println("refused: " + e.getResponseBodyAsString().strip());
            }
        };
    }
}
