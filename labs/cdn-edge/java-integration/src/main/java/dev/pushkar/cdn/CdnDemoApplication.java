package dev.pushkar.cdn;

import org.slf4j.LoggerFactory;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientException;

import java.time.Duration;

/**
 * A website behind the edge.
 *
 * <p>Run this in labs/cdn-edge/java-integration, and the edge in labs/cdn-edge:
 * <pre>
 * mvn spring-boot:run
 * go run ./cmd/edge -version 1
 * </pre>
 *
 * <p>Then ask the edge twice, change the page, and ask again:
 * <pre>
 * curl -i http://localhost:8080/news
 * curl -X PUT -H "Content-Type: text/plain" -d "new text" http://localhost:9000/news
 * </pre>
 */
@SpringBootApplication
public class CdnDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(CdnDemoApplication.class, args);
    }

    @RestController
    static class NewsController {

        private final CdnClient cdn;
        private volatile String news = "nothing has happened yet";

        NewsController(CdnClient cdn) {
            this.cdn = cdn;
        }

        /** The edge may show the page for a minute, and help out with an old one after that. */
        @GetMapping("/news")
        ResponseEntity<String> read() {
            var rules = CacheControl.maxAge(Duration.ofSeconds(60))
                    .staleWhileRevalidate(Duration.ofSeconds(30))
                    .staleIfError(Duration.ofMinutes(10));
            return ResponseEntity.ok().cacheControl(rules).body(news);
        }

        /** Without this header, Spring sends none, and the edge keeps nothing. */
        @GetMapping("/account")
        ResponseEntity<String> account() {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body("only for you");
        }

        @PutMapping("/news")
        String write(@RequestBody String text) {
            news = text;             // first the new page,
            try {
                cdn.purge("/news");  // then the copies
                return "changed\n";
            } catch (RestClientException e) {
                // The page is saved. The edge shows the old one a little longer.
                LoggerFactory.getLogger(getClass()).warn("the purge did not work: {}", e.getMessage());
                return "changed, visitors see it in a minute at the latest\n";
            }
        }
    }
}
