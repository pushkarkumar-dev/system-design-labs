package dev.pushkar.ratelimit;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * A small application behind the limiter.
 *
 * <p>Start the Go server first, in labs/rate-limiter, with a limit of 10:
 * <pre>go run ./cmd/server -limit 10</pre>
 *
 * <p>Then run this, in labs/rate-limiter/java-integration:
 * <pre>mvn spring-boot:run</pre>
 *
 * <p>And send 11 requests. The last one gets a 429:
 * <pre>curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:8081/api/data?n=[1-11]"</pre>
 */
@SpringBootApplication
public class RateLimiterDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(RateLimiterDemoApplication.class, args);
    }

    @RestController
    static class DemoController {

        /** Under /api, so the limiter is asked before this method runs. */
        @GetMapping("/api/data")
        public Map<String, String> data() {
            return Map.of("message", "hello");
        }

        /** Not under /api: nobody counts this one. */
        @GetMapping("/public/ping")
        public Map<String, String> ping() {
            return Map.of("status", "ok");
        }
    }
}
