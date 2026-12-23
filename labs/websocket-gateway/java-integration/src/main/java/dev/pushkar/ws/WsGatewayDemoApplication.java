package dev.pushkar.ws;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.event.EventListener;

/**
 * Two phones in Java, ann and bob, in a room of the Go gateway.
 *
 * Start the gateway first, in labs/websocket-gateway:
 *   go run ./cmd/server
 *
 * Then run this, in labs/websocket-gateway/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class WsGatewayDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(WsGatewayDemoApplication.class, args);
    }

    /** ann is the phone of this application, bob is one more. */
    @Bean
    CommandLineRunner demo(WsGatewayClient ann, WsGatewayProperties gateway) {
        return args -> {
            try (var bob = new WsGatewayClient(gateway, event -> print("bob", event))) {
                ann.join("tea", "ann");
                bob.join("tea", "bob");
                ann.say("Who wants tea?");
                pause();

                System.out.println("-- bob is gone for a moment");
                bob.close();
                ann.say("Black or green?");
                ann.say("Bob?");
                pause();

                System.out.println("-- bob comes back");
                bob.comeBack();
                bob.say("Green, please.");
                pause();
            }
        };
    }

    @EventListener
    void on(WsGatewayClient.Event event) {
        print("ann", event);
    }

    private static void print(String who, WsGatewayClient.Event event) {
        var what = event.text() == null ? event.event() + ", here: " + event.here() : event.text();
        System.out.printf("%s hears %d  %s: %s%n", who, event.number(), event.user(), what);
    }

    private static void pause() throws InterruptedException {
        Thread.sleep(300);
    }
}
