package dev.pushkar.faas;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.web.client.RestClientResponseException;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

/**
 * Sends some calls to this lab's runtime and prints what they cost.
 *
 * Start the runtime first, in labs/faas-runtime. Try the versions 0 to 3:
 *   go run ./cmd/server -version 1
 *
 * Then run this, in labs/faas-runtime/java-integration:
 *   mvn spring-boot:run
 *
 * It keeps running, with the same function in Java:
 *   curl -H 'Content-Type: text/plain' -d 7 localhost:8081/primesFunction
 */
@SpringBootApplication
public class FaasDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(FaasDemoApplication.class, args);
    }

    @Bean
    @Profile("!test")
    CommandLineRunner demo(FaasClient faas) {
        return args -> {
            System.out.println(faas.invoke("primes", "1000003"));
            for (int round = 1; round <= 2; round++) {
                var before = faas.stats("primes");
                long millis = tenAtOnce(faas);
                var after = faas.stats("primes");
                System.out.printf("ten calls at once: %d ms, %d waited for the start-up code, %d for a photo, %d found a free room%n",
                        millis, after.cold() - before.cold(), after.restored() - before.restored(), after.warm() - before.warm());
            }
            for (var mistake : new String[]{"hang", "crash"}) {
                try {
                    faas.invoke("primes", mistake);
                } catch (RestClientResponseException e) {
                    System.out.println(mistake + ": " + e.getStatusCode());
                }
            }
            System.out.println(faas.stats("primes"));
        };
    }

    private static long tenAtOnce(FaasClient faas) {
        var threads = Executors.newFixedThreadPool(10);
        long begin = System.nanoTime();
        var calls = IntStream.range(0, 10)
                .mapToObj(i -> CompletableFuture.supplyAsync(() -> faas.invoke("primes", "7"), threads))
                .toList();
        calls.forEach(CompletableFuture::join);
        threads.shutdown();
        return (System.nanoTime() - begin) / 1_000_000;
    }
}
