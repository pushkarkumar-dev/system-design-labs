package dev.pushkar.vector;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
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
class VectorApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private final Map<String, String> requests = new ConcurrentHashMap<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(VectorAutoConfiguration.class))
                .withPropertyValues("vector.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String text) {
        server.createContext(path, exchange -> {
            requests.put(path, new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = text.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_client_reads_what_the_server_writes() {
        answer("/add", 200, "{\"id\":\"A\",\"index_size\":7}");
        answer("/delete", 200, "{\"deleted\":1,\"index_size\":6}");

        app.run(context -> {
            var client = context.getBean(VectorClient.class);
            assertThat(client.add("A", new float[] {1, 0})).isEqualTo(7);
            assertThat(client.delete(List.of("A", "never there"))).isEqualTo(1);
            assertThat(requests.get("/add")).isEqualTo("{\"id\":\"A\",\"vector\":[1.0,0.0]}");
        });
    }

    @Test
    void a_search_gives_back_the_texts_with_their_scores() {
        answer("/add", 200, "{\"id\":\"b\",\"index_size\":2}");
        answer("/search", 200, "{\"results\":[{\"id\":\"b\",\"score\":0.6},{\"id\":\"a\",\"score\":0.25}],\"measured\":2}");

        app.run(context -> {
            var store = context.getBean(VectorStore.class);
            store.add(List.of(new Document("a", "red apple", Map.of()), new Document("b", "green pear", Map.of())));

            var all = store.similaritySearch(SearchRequest.builder().query("a pear").topK(2).build());
            assertThat(all).extracting(Document::getText).containsExactly("green pear", "red apple");
            assertThat(all.get(0).getScore()).isEqualTo(0.6);

            var good = store.similaritySearch(
                    SearchRequest.builder().query("a pear").topK(2).similarityThreshold(0.5).build());
            assertThat(good).extracting(Document::getId).containsExactly("b");
        });
    }

    @Test
    void a_vector_of_another_length_is_an_error() {
        answer("/add", 400, "this index holds vectors of 2 numbers, got 3");

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(VectorClient.class).add("A", new float[] {1, 0, 0}))
                .isInstanceOf(RestClientException.class));
    }
}
