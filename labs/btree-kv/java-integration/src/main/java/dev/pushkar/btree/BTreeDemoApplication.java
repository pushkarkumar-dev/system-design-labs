package dev.pushkar.btree;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * A small application that writes records to the tree and reads them back.
 *
 * Start the Rust server first, in labs/btree-kv:
 *   cargo run --release -- --path demo.db
 *
 * Then run this, in labs/btree-kv/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class BTreeDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(BTreeDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(BTreeService btree) {
        return args -> {
            System.out.println("health: " + btree.health().getStatus());

            btree.put("user:1002", "bob");
            btree.put("product:103", "teapot");
            btree.put("user:1001", "alice");
            btree.put("product:101", "kettle");
            btree.put("product:102", "mug");
            System.out.println("five records written, in no order");

            System.out.println("user:1001 = " + btree.get("user:1001").orElse("not there"));
            System.out.println("reads from the cache: " + btree.cacheHits());

            System.out.println("all products, in order:");
            btree.range("product:", "product:~")
                    .forEach(record -> System.out.println("  " + record.key() + " = " + record.value()));

            btree.delete("user:1002");
            System.out.println("deleted user:1002 = " + btree.get("user:1002").orElse("not there"));
            System.out.println("reads from the cache: " + btree.cacheHits());
        };
    }
}
