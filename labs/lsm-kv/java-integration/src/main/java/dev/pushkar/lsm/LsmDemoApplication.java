package dev.pushkar.lsm;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * A small application that writes, reads and deletes.
 *
 * Start the Rust server first, in labs/lsm-kv:
 *   cargo run --release -- --dir demo-data
 *
 * Then run this, in labs/lsm-kv/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class LsmDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(LsmDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(LsmService lsm, LsmClient store) {
        return args -> {
            System.out.println("health: " + lsm.health().getStatus());

            lsm.put("user:1001", "ana, free plan");
            lsm.put("user:1002", "ben, free plan");
            lsm.put("user:1001", "ana, paid plan");
            System.out.println("user:1001 from the cache: " + lsm.get("user:1001").orElse("not found"));
            System.out.println("user:1001 from the store: " + store.get("user:1001").orElse("not found"));

            lsm.delete("user:1002");
            System.out.println("user:1002 after a delete: " + lsm.get("user:1002").orElse("not found"));
            System.out.println("reads from the cache: " + lsm.cacheHits());
        };
    }
}
