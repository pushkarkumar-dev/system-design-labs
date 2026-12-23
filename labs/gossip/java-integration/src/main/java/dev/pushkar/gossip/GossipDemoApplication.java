package dev.pushkar.gossip;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Shows what one gossip node knows about the cluster, and keeps running.
 *
 * Start three nodes first, each in its own terminal, in labs/gossip:
 *   go run ./cmd/server --http-port 8080 --gossip-addr 127.0.0.1:7946
 *   go run ./cmd/server --http-port 8081 --gossip-addr 127.0.0.1:7947 --join 127.0.0.1:7946
 *   go run ./cmd/server --http-port 8082 --gossip-addr 127.0.0.1:7948 --join 127.0.0.1:7946
 *
 * Then run this, in labs/gossip/java-integration:
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=9090
 *
 * Stop the third node and watch http://localhost:9090/actuator/health.
 */
@SpringBootApplication
public class GossipDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(GossipDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(GossipClient gossip, ClusterHealthService cluster) {
        return args -> {
            cluster.refreshMembers();
            var stats = gossip.getStats();
            System.out.printf("node %s (%s) knows %d members%n",
                    stats.selfAddr(), stats.version(), stats.memberCount());
            gossip.getMembers().forEach(m ->
                    System.out.printf("  %-22s %s%n", m.addr(), m.status()));
            System.out.printf("it has sent %d messages with %d bytes%n",
                    stats.messagesSent(), stats.bytesSent());
            System.out.println("health: " + cluster.health());
        };
    }
}
