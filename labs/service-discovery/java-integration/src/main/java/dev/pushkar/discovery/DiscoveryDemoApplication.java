package dev.pushkar.discovery;

import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * This application is "orders" and wants to call "payment". It plays three
 * payment servers, takes one out, and shows how fast its own list follows.
 *
 * Start the registry first, in labs/service-discovery:
 *   go run ./cmd/server
 *
 * Then run this, in labs/service-discovery/java-integration:
 *   mvn spring-boot:run
 *
 * It keeps running, and curl localhost:8080/services/orders shows it on the list.
 * Stop it, and it is gone at once.
 */
@SpringBootApplication
public class DiscoveryDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(DiscoveryDemoApplication.class, args);
    }

    @Bean
    ServiceList payment(DiscoveryClient registry) {
        return new ServiceList(registry, "payment");
    }

    @Bean
    CommandLineRunner demo(DiscoveryClient registry, ServiceList payment) {
        return args -> {
            for (int i = 1; i <= 3; i++) {
                registry.register(new Instance("payment", "pay-" + i, "10.0.0." + i + ":8080"));
            }
            waitFor(payment, 3);
            for (int i = 1; i <= 4; i++) {
                System.out.printf("request %d goes to %s%n", i, payment.next().addr());
            }

            var second = payment.servers().get(1);
            var began = System.nanoTime();
            registry.deregister(second);
            waitFor(payment, 2);
            System.out.printf("%s has left, and %.1f ms later our own list is right%n",
                    second.id(), (System.nanoTime() - began) / 1e6);
            for (int i = 5; i <= 8; i++) {
                System.out.printf("request %d goes to %s%n", i, payment.next().addr());
            }
            System.out.println("on the list of orders: " + registry.getInstances("orders"));
        };
    }

    private static void waitFor(ServiceList list, int size) throws InterruptedException {
        while (list.servers().size() != size) {
            Thread.sleep(1);
        }
    }
}
