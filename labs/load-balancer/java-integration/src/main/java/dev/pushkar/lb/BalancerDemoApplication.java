package dev.pushkar.lb;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.TreeMap;

/**
 * Three small servers, and visitors who reach them through the Go balancer.
 *
 * Start the balancer first, in labs/load-balancer:
 *   go run ./cmd/server
 *
 * Then run this, in labs/load-balancer/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class BalancerDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(BalancerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(BalancerClient balancer, @Value("${demo.ports}") List<Integer> ports) {
        return args -> {
            var servers = new SmallServer[ports.size()];
            for (int i = 0; i < servers.length; i++) {
                servers[i] = new SmallServer(String.valueOf((char) ('A' + i)), ports.get(i));
            }

            visit("all three are up", balancer);
            servers[1].stop();
            visit("B is stopped", balancer);
            servers[1].start();
            Thread.sleep(5500); // the rest of a server that is out
            visit("B is back, 5 seconds later", balancer);

            for (var server : servers) {
                server.stop();
            }
        };
    }

    /** Twenty page views and ten orders, and what the visitors noticed. */
    private static void visit(String when, BalancerClient balancer) {
        var by = new TreeMap<String, Integer>();
        int views = 0, orders = 0;
        for (int i = 0; i < 30; i++) {
            boolean order = i % 3 == 2;
            var answer = order ? balancer.post("/order", "one tea") : balancer.get("/menu");
            if (answer.ok()) {
                by.merge(answer.server(), 1, Integer::sum);
            } else if (order) {
                orders++;
            } else {
                views++;
            }
        }
        System.out.println(when);
        System.out.println("  answered by " + by + ", page views with an error: " + views + ", orders with an error: " + orders);
        var out = balancer.servers().stream().filter(BalancerClient.Server::out).map(BalancerClient.Server::url).toList();
        System.out.println("  servers that are out: " + out);
    }
}
