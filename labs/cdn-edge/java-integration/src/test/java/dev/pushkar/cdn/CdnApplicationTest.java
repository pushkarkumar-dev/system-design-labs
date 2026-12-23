package dev.pushkar.cdn;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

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
 * Starts the whole website next to a small server that plays the edge. As soon
 * as a purge arrives there, a visitor comes and asks the website for the page.
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = RANDOM_PORT)
class CdnApplicationTest {

    private static final HttpServer edge = start();
    private static final List<String> purged = new CopyOnWriteArrayList<>();
    private static volatile int website;
    private static volatile boolean broken;
    private static volatile String copyAfterPurge;

    @Autowired
    private TestRestTemplate browser;

    @Autowired
    private CdnClient cdn;

    @DynamicPropertySource
    static void whereTheEdgeIs(DynamicPropertyRegistry registry) {
        registry.add("cdn.edge-url", () -> "http://127.0.0.1:" + edge.getAddress().getPort());
        // The first page of a website that has just started can take longer than 500 ms.
        registry.add("cdn.timeout", () -> "10s");
    }

    private static HttpServer start() {
        try {
            var server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(r -> {
                var thread = new Thread(r);
                thread.setDaemon(true);
                return thread;
            }));
            server.createContext("/edge/purge", exchange -> {
                purged.add(exchange.getRequestMethod() + " " + exchange.getRequestURI().getQuery());
                if (!broken) {
                    copyAfterPurge = RestClient.create("http://127.0.0.1:" + website)
                            .get().uri("/news").retrieve().body(String.class);
                }
                exchange.sendResponseHeaders(broken ? 500 : 204, -1);
                exchange.close();
            });
            server.createContext("/edge/stats", exchange -> {
                var body = "{\"HIT\":3,\"MISS\":1}\n".getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, body.length);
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

    @BeforeEach
    void newDay(@LocalServerPort int port) {
        website = port;
        broken = false;
        purged.clear();
    }

    @AfterAll
    static void stop() {
        edge.stop(0);
    }

    private String write(String text) {
        return browser.exchange("/news", HttpMethod.PUT, new HttpEntity<>(text), String.class).getBody();
    }

    @Test
    void the_website_says_how_long_a_copy_is_good() {
        var rules = browser.getForEntity("/news", String.class).getHeaders().getCacheControl();
        assertThat(rules).contains("max-age=60", "stale-while-revalidate=30", "stale-if-error=600");

        rules = browser.getForEntity("/account", String.class).getHeaders().getCacheControl();
        assertThat(rules).isEqualTo("no-store");
    }

    /** A visitor who comes right after the purge has to find the new page. */
    @Test
    void the_new_page_is_saved_before_the_copies_go() {
        assertThat(write("it rains")).isEqualTo("changed\n");
        assertThat(purged).containsExactly("DELETE url=/news");
        assertThat(copyAfterPurge).isEqualTo("it rains");
    }

    @Test
    void a_broken_edge_does_not_stop_the_editor() {
        broken = true;
        assertThat(write("the sun shines")).startsWith("changed, visitors see it");
        assertThat(browser.getForObject("/news", String.class)).isEqualTo("the sun shines");
    }

    @Test
    void the_numbers_of_the_edge_arrive() {
        assertThat(cdn.stats()).containsEntry("HIT", 3).containsEntry("MISS", 1);
    }
}
