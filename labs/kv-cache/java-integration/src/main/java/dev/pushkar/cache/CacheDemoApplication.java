package dev.pushkar.cache;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.data.redis.autoconfigure.DataRedisProperties;
import org.springframework.context.annotation.Bean;
import redis.clients.jedis.Jedis;

/**
 * A small application that uses the cache in two ways: with Jedis, and with
 * Spring's cache annotations.
 *
 * Start the Rust server first, in labs/kv-cache:
 *   cargo run --release
 *
 * Then run this, in labs/kv-cache/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class CacheDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(CacheDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(DataRedisProperties redis, OrderService orders, OrderDatabase database) {
        return args -> {
            try (var jedis = new Jedis(redis.getHost(), redis.getPort())) {
                System.out.println("ping: " + jedis.ping());
                jedis.setex("token:ana", 300, "secret");
                System.out.println("token: " + jedis.get("token:ana") + ", " + jedis.ttl("token:ana") + " seconds left");
                jedis.del("token:ana");
                System.out.println("after a delete: " + jedis.get("token:ana"));
            }

            orders.save(new Order(1001, "ana", "paid"));
            for (int i = 0; i < 10; i++) {
                orders.find(1001);
            }
            System.out.println("read an order ten times, the database was asked: " + database.reads());

            orders.save(new Order(1001, "ana", "shipped"));
            System.out.println("after an update: " + orders.find(1001).orElseThrow());

            orders.delete(1001);
            System.out.println("after a delete: " + orders.find(1001));
        };
    }
}
