package dev.pushkar.wal;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * A small application that writes to the log and reads it back.
 *
 * Start the Rust server first, in labs/wal:
 *   cargo run --release -- --path demo.log
 *
 * Then run this, in labs/wal/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class WalDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(WalDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(WalService wal) {
        return args -> {
            System.out.println("health: " + wal.health().getStatus());

            long o1 = wal.append("order:created:id=1001:user=42:total=149.99");
            long o2 = wal.append("order:paid:id=1001:method=card:ref=txn_abc");
            long o3 = wal.append("order:shipped:id=1001:carrier=UPS:tracking=1Z999");

            System.out.printf("three records, offsets %d, %d, %d%n", o1, o2, o3);

            System.out.println("read back " + o2 + ": " + wal.get(o2));
            System.out.println("reads from the cache: " + wal.cacheHits());

            System.out.println("everything in the log:");
            wal.replaySince(0).forEach(entry -> System.out.println("  " + entry));
        };
    }
}
