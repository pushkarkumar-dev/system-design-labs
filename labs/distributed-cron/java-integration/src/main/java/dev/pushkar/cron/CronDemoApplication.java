package dev.pushkar.cron;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Sends a report every 20 seconds. Start it twice, and still one report arrives.
 *
 * Start the server first, in labs/distributed-cron:
 *   go run ./cmd/server
 *
 * Then run this two times, in labs/distributed-cron/java-integration:
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--cron.name=java-1
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--cron.name=java-2
 *
 * And look into the mailbox:
 *   curl localhost:8080/mails
 */
@SpringBootApplication
public class CronDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(CronDemoApplication.class, args);
    }
}
