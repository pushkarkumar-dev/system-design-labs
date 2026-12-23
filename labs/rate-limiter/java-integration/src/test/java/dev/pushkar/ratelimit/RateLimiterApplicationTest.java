package dev.pushkar.ratelimit;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT;

/**
 * Starts the whole application against a small server that gives the answers of
 * the Go server, copied from a real run. It finds what a mocked client cannot:
 * RestClient makes an exception out of a 429, and then everybody gets in.
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = RANDOM_PORT, properties = "server.forward-headers-strategy=native")
class RateLimiterApplicationTest {

    private static final HttpServer limiter = start();
    private static final List<String> questions = new CopyOnWriteArrayList<>();
    private static volatile String mood;

    @Autowired
    private TestRestTemplate visitor;

    @DynamicPropertySource
    static void whereTheLimiterIs(DynamicPropertyRegistry registry) {
        registry.add("rate-limiter.service-url", () -> "http://127.0.0.1:" + limiter.getAddress().getPort());
    }

    private static HttpServer start() {
        try {
            var server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                var thread = new Thread(r);
                thread.setDaemon(true);
                return thread;
            }));
            server.createContext("/check", exchange -> {
                questions.add(exchange.getRequestURI().getQuery());
                boolean yes = mood.equals("yes");
                if (mood.equals("hangs")) {
                    sleep(3_000);
                }
                var body = (yes ? "{\"allowed\":true,\"remaining\":9,\"retry_after\":0}\n"
                        : "{\"allowed\":false,\"remaining\":0,\"retry_after\":45}\n").getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                if (!yes) {
                    exchange.getResponseHeaders().add("Retry-After", "45");
                }
                exchange.sendResponseHeaders(mood.equals("broken") ? 500 : yes ? 200 : 429, body.length);
                try (var out = exchange.getResponseBody()) {
                    out.write(body);
                }
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    @BeforeEach
    void goodMood() {
        mood = "yes";
        questions.clear();
    }

    @AfterAll
    static void stop() {
        limiter.stop(0);
    }

    private ResponseEntity<String> get(String path, String... headers) {
        var all = new HttpHeaders();
        for (int i = 0; i < headers.length; i += 2) {
            all.add(headers[i], headers[i + 1]);
        }
        return visitor.exchange(path, HttpMethod.GET, new HttpEntity<>(all), String.class);
    }

    @Test
    void a_yes_reaches_the_controller() {
        var answer = get("/api/data");
        assertThat(answer.getStatusCode().value()).isEqualTo(200);
        assertThat(answer.getBody()).isEqualTo("{\"message\":\"hello\"}");
        assertThat(answer.getHeaders().getFirst("X-RateLimit-Remaining")).isEqualTo("9");
    }

    @Test
    void a_no_becomes_a_429_with_the_time_to_wait() {
        mood = "no";
        var answer = get("/api/data");
        assertThat(answer.getStatusCode().value()).isEqualTo(429);
        assertThat(answer.getHeaders().getFirst("Retry-After")).isEqualTo("45");
        assertThat(answer.getBody()).isEqualTo("{\"error\":\"rate limit exceeded\"}");
    }

    @Test
    void a_visitor_cannot_choose_his_own_limit() {
        get("/api/data", "X-Tier", "premium");
        assertThat(questions).containsExactly("key=ip:127.0.0.1&tier=free");
    }

    @Test
    void a_visitor_cannot_become_somebody_new() {
        get("/api/data", "X-API-Key", "invented-1");
        get("/api/data", "X-API-Key", "invented-2&tier=premium");
        assertThat(questions).containsOnly("key=ip:127.0.0.1&tier=free");
    }

    /** The proxy (127.0.0.1) has seen 203.0.113.7. The address before it was written by the visitor. */
    @Test
    void behind_a_proxy_the_address_that_the_proxy_has_seen_counts() {
        get("/api/data", "X-Forwarded-For", "198.51.100.1, 203.0.113.7");
        get("/api/data", "X-Forwarded-For", "198.51.100.2, 203.0.113.7");
        assertThat(questions).containsOnly("key=ip:203.0.113.7&tier=free");
    }

    @Test
    void a_key_that_we_gave_out_has_the_tier_of_our_list() {
        get("/api/data", "X-API-Key", "demo-premium", "X-Tier", "free");
        assertThat(questions).containsExactly("key=key:demo-premium&tier=premium");
    }

    @Test
    void nobody_counts_what_is_not_under_api() {
        mood = "no";
        assertThat(get("/public/ping").getStatusCode().value()).isEqualTo(200);
        assertThat(questions).isEmpty();
    }

    @Test
    void a_limiter_that_is_broken_or_hangs_does_not_stop_the_application() {
        mood = "broken";
        assertThat(get("/api/data").getStatusCode().value()).isEqualTo(200);

        mood = "hangs";
        long before = System.nanoTime();
        assertThat(get("/api/data").getStatusCode().value()).isEqualTo(200);
        assertThat((System.nanoTime() - before) / 1_000_000).as("ms").isLessThan(2_000);
    }
}
