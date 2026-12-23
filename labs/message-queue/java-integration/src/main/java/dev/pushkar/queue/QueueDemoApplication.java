package dev.pushkar.queue;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Ten orders, and one of them makes the worker fail every time.
 *
 * <p>Start the Go server first, in labs/message-queue:
 * <pre>go run ./cmd/server</pre>
 *
 * <p>Then run this, in labs/message-queue/java-integration:
 * <pre>mvn spring-boot:run</pre>
 */
@SpringBootApplication
public class QueueDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(QueueDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(QueueClient client, QueueWorker worker) {
        return args -> {
            client.create("orders-dead", 30, 1, "");
            client.create("orders", 2, 3, "orders-dead"); // hidden for 2 s, 3 tries
            for (int i = 0; i < 10; i++) {
                client.send("orders", "order " + i);
            }
            System.out.println("sent 10 orders, and order 4 is broken");

            long start = System.nanoTime();
            var worked = true;
            while (worked) {
                worked = worker.work("orders", message -> {
                    var broken = message.body().equals("order 4");
                    System.out.printf("%4.1f s  %s, try %d: %s%n", (System.nanoTime() - start) / 1e9,
                            message.body(), message.receives(), broken ? "failed" : "done");
                    if (broken) throw new IllegalStateException("no such product");
                });
            }

            System.out.println("nothing left to do. The dead letters:");
            for (var letter : client.receive("orders-dead", 10, 0)) {
                System.out.printf("        %s, after %d tries%n", letter.body(), letter.receives() - 1);
                client.delete("orders-dead", letter.receipt());
            }
        };
    }
}
