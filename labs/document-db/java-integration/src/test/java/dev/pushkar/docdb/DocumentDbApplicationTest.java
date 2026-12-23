package dev.pushkar.docdb;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class DocumentDbApplicationTest {

    record User(String name) {}

    private final Map<String, String> requests = new ConcurrentHashMap<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class, DocumentDbAutoConfiguration.class))
                .withPropertyValues("doc-db.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String type, String text) {
        server.createContext(path, exchange -> {
            requests.put(path, new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = text.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_application_starts_and_understands_the_server() {
        var json = "application/json";
        answer("/collections/users/docs", 200, json, "{\"id\":2}");
        answer("/collections/users/docs/2", 200, json, "{\"_id\":2,\"name\":\"ben\"}");
        answer("/collections/users/find", 200, json,
                "{\"documents\":[{\"_id\":2,\"name\":\"ben\"}],\"read\":1,\"index\":\"name\"}");
        answer("/collections/users/indexes", 200, json, "");

        app.run(context -> {
            var template = context.getBean(DocumentDbTemplate.class);
            var client = context.getBean(DocumentDbClient.class);
            assertThat(template.insert("users", new User("ben"))).isEqualTo(2);
            assertThat(template.findById("users", 2, User.class)).contains(new User("ben"));
            client.createIndex("users", "name");
            assertThat(template.find("users", Map.of("name", "ben"), User.class)).containsExactly(new User("ben"));
            assertThat(client.find("users", Map.of("name", "ben")).read()).isEqualTo(1);
            assertThat(client.replace("users", 2, Map.of("name", "ben"))).isTrue();
        });
        assertThat(requests)
                .containsEntry("/collections/users/docs", "{\"name\":\"ben\"}")
                .containsEntry("/collections/users/find", "{\"filter\":{\"name\":\"ben\"}}")
                .containsEntry("/collections/users/indexes", "{\"field\":\"name\"}");
    }

    @Test
    void a_missing_document_is_empty_and_a_broken_database_is_an_error() {
        var text = "text/plain; charset=utf-8";
        answer("/collections/users/docs/1", 404, text, "there is no such document");
        answer("/collections/users/docs/2", 500, text, "the database has a problem");
        answer("/collections/Members/docs", 400, text, "a collection name has up to 64 of these: a-z 0-9 - _");

        app.run(context -> {
            var client = context.getBean(DocumentDbClient.class);
            assertThat(client.get("users", 1)).isEmpty();
            assertThat(client.replace("users", 1, Map.of())).isFalse();
            assertThatThrownBy(() -> client.get("users", 2)).isInstanceOf(HttpServerErrorException.class);
            assertThatThrownBy(() -> client.insert("Members", Map.of()))
                    .isInstanceOf(HttpClientErrorException.BadRequest.class)
                    .hasMessageContaining("up to 64");
        });
    }
}
