package dev.pushkar.raft;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.time.Duration;

/**
 * Writes to a cluster while its leader falls over, and then counts what is left.
 *
 * <p>Start the cluster first, in {@code labs/raft}:
 * <pre>
 *   go run ./cmd/server --nodes 3 --base-port 8080
 * </pre>
 * Then this, in {@code labs/raft/java-integration}:
 * <pre>
 *   mvn spring-boot:run
 * </pre>
 */
@SpringBootApplication
public class RaftDemoApplication {

    public static void main(String[] args) {
        System.exit(SpringApplication.exit(SpringApplication.run(RaftDemoApplication.class, args)));
    }

    @Bean
    CommandLineRunner demo(RaftClusterService cluster) {
        return args -> {
            RaftClient leader = cluster.waitForLeader(Duration.ofSeconds(5));
            System.out.println("The leader is " + leader.baseUrl());

            int confirmed = write(cluster, 1, 50);
            System.out.println("The leader is switched off now.");
            leader.stop();
            confirmed += write(cluster, 51, 100);
            leader.start();
            System.out.println("Confirmed commands: " + confirmed);

            int there = 0;
            for (int i = 1; i <= 100; i++) {
                if (("value" + i).equals(cluster.execute("GET key" + i).value())) {
                    there++;
                }
            }
            System.out.println("Still there:        " + there);

            Thread.sleep(500); // the old leader catches up
            for (RaftClient node : cluster.nodes()) {
                RaftClient.NodeState s = node.getState();
                System.out.printf("node %d  %-9s term %d  safe up to %d%n", s.id(), s.state(), s.term(), s.commitIndex());
            }
        };
    }

    /** SET can be sent again when nobody knows how it ended: twice is as good as once. */
    private static int write(RaftClusterService cluster, int from, int to) {
        int confirmed = 0;
        for (int i = from; i <= to; i++) {
            String command = "SET key" + i + " value" + i;
            try {
                cluster.execute(command);
            } catch (UnknownOutcomeException e) {
                cluster.execute(command);
            }
            confirmed++;
        }
        return confirmed;
    }
}
