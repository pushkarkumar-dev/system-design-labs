package dev.pushkar.search;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class SearchApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private final Map<String, String> requests = new ConcurrentHashMap<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(SearchAutoConfiguration.class))
                .withPropertyValues("search.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            requests.put(path, exchange.getRequestMethod() + " " + exchange.getRequestURI() + " "
                    + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_application_starts_and_understands_the_server() {
        answer("/index", 200, "{\"ok\":true}");
        answer("/commit", 200, "{\"documents\":1,\"file_bytes\":27}");
        answer("/search", 200, "{\"results\":[{\"doc_id\":1,\"score\":0.13}]}");
        answer("/doc", 200, "{\"ok\":true}");

        app.run(context -> {
            var articles = context.getBean(SearchRepository.class);
            articles.saveAll(List.of(new Article(1, "Red", "apple")));
            assertThat(requests.get("/index")).startsWith("POST /index ")
                    .contains("\"doc_id\":1", "\"text\":\"Red apple\"");

            var found = articles.search("red apple");
            assertThat(found).extracting(f -> f.article().title()).containsExactly("Red");
            assertThat(found.get(0).score()).isEqualTo(0.13);
            assertThat(requests.get("/search")).startsWith("GET /search?q=red%20apple&limit=10");

            articles.delete(1);
            assertThat(requests.get("/doc")).startsWith("DELETE /doc?id=1");
            assertThat(context.getBean(SearchClient.class).commit().fileBytes()).isEqualTo(27);
        });
    }

    @Test
    void an_index_that_could_not_be_saved_is_an_error() {
        answer("/index", 200, "{\"ok\":true}");
        answer("/commit", 500, "");

        app.run(context -> assertThatThrownBy(() -> context.getBean(SearchRepository.class)
                .saveAll(List.of(new Article(1, "Red", "apple"))))
                .isInstanceOf(RestClientException.class));
    }
}
