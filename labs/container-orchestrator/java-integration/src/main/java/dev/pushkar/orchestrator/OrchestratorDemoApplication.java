package dev.pushkar.orchestrator;

import io.fabric8.kubernetes.client.readiness.Readiness;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.stream.Collectors;

/**
 * Asks for three pods, kills one of them, and brings a new image.
 *
 * Start the cluster first, in labs/container-orchestrator:
 *   go run ./cmd/server
 *
 * Then run this, in labs/container-orchestrator/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class OrchestratorDemoApplication {

    public static void main(String[] args) {
        // close() also ends the threads of the Kubernetes client. Without it, the program goes on for a while.
        SpringApplication.run(OrchestratorDemoApplication.class, args).close();
    }

    @Bean
    CommandLineRunner demo(OrchestratorClient orchestrator) {
        return args -> {
            System.out.println("wanted: 3 pods with shop:1");
            orchestrator.want("shop", "shop:1", 3);
            watch(orchestrator, "shop:1");

            var victim = orchestrator.pods("shop").get(0).getMetadata().getName();
            System.out.println("killed: " + victim);
            orchestrator.kill(victim);
            watch(orchestrator, "shop:1");

            System.out.println("wanted: 3 pods with shop:2");
            orchestrator.want("shop", "shop:2", 3);
            watch(orchestrator, "shop:2");
        };
    }

    /** Prints the pods once a second, until everything is as wanted. */
    private static void watch(OrchestratorClient orchestrator, String image) throws InterruptedException {
        for (int second = 0; second < 60; second++) {
            System.out.println("  " + orchestrator.pods("shop").stream()
                    .map(pod -> pod.getMetadata().getName()
                            + " " + OrchestratorClient.image(pod)
                            + (Readiness.isPodReady(pod) ? " ready" : " ..."))
                    .collect(Collectors.joining(", ")));
            if (orchestrator.isDone("shop", image, 3)) return;
            Thread.sleep(1000);
        }
        System.out.println("  not finished after a minute");
    }
}
