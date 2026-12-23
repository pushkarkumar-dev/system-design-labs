package dev.pushkar.obs;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * The website of the shop. It sells a cake to Fay, and then prints where her two seconds went.
 *
 * Start the Go server first, in labs/observability:
 *   go run ./cmd/server
 *
 * Then run this, in labs/observability/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
@RestController
public class ObsDemoApplication {

    private final ObsClient go;

    ObsDemoApplication(ObsClient go) {
        this.go = go;
    }

    @PostMapping("/checkout")
    String checkout(@RequestParam String customer, @RequestParam String item) {
        return go.buy(customer, item);
    }

    public static void main(String[] args) throws InterruptedException {
        var app = (ServletWebServerApplicationContext) SpringApplication.run(ObsDemoApplication.class, args);
        var website = RestClient.create("http://localhost:" + app.getWebServer().getPort());

        var answer = website.post().uri("/checkout?customer=fay&item=cake").retrieve().toBodilessEntity();
        var trace = answer.getHeaders().getFirst("X-Trace");
        Thread.sleep(500);   // our own piece is sent after the answer

        System.out.println("The trace " + trace + ":");
        for (var piece : app.getBean(ObsClient.class).trace(trace)) {
            System.out.printf("  %-8s %7.0f ms, %7.0f of its own%n", piece.service(), piece.ms(), piece.ownMs());
        }
    }
}
