package dev.pushkar.hashing;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * Puts five servers on the ring, asks for 1,000 keys, adds a sixth server and
 * counts the keys that moved.
 *
 * Start the Go server first, in labs/consistent-hashing:
 *   go run ./cmd/server
 *
 * Then run this, in labs/consistent-hashing/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class HashRingDemoApplication {

    private static final int KEYS = 1_000;

    public static void main(String[] args) {
        SpringApplication.run(HashRingDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(HashRingRouter router) {
        return args -> {
            for (int i = 1; i <= 5; i++) {
                router.addNode("cache.0" + i, "cache-0" + i + ".example:6379");
            }
            var before = firstServers(router);
            System.out.println("five servers:  " + keysPerServer(before));

            router.addNode("cache.06", "cache-06.example:6379");
            var after = firstServers(router);
            System.out.println("and a sixth:   " + keysPerServer(after));

            long moved = before.keySet().stream()
                    .filter(key -> !before.get(key).equals(after.get(key)))
                    .count();
            long toTheNewOne = after.values().stream().filter("cache.06"::equals).count();
            System.out.printf("%d of %d keys moved, %d of them to the new server%n", moved, KEYS, toTheNewOne);

            router.servers("user:42").forEach(s -> System.out.println("user:42 is on " + s.addr()));
            router.routeRequest("user:42");
            System.out.println("lookups from the cache: " + router.cacheHits());
            System.out.println("health: " + router.health().getStatus());
        };
    }

    private static Map<String, String> firstServers(HashRingRouter router) {
        var names = new HashMap<String, String>();
        for (int i = 0; i < KEYS; i++) {
            names.put("key:" + i, router.servers("key:" + i).get(0).node());
        }
        return names;
    }

    private static Map<String, Integer> keysPerServer(Map<String, String> names) {
        var counts = new TreeMap<String, Integer>();
        names.values().forEach(name -> counts.merge(name, 1, Integer::sum));
        return counts;
    }
}
