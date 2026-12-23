package dev.pushkar.btree;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Status;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.context.annotation.ImportCandidates;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class BTreeApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(BTreeAutoConfiguration.class))
                .withPropertyValues("btree.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void spring_boot_finds_the_configuration_by_itself() {
        assertThat(ImportCandidates.load(AutoConfiguration.class, getClass().getClassLoader()))
                .contains(BTreeAutoConfiguration.class.getName());
    }

    @Test
    void the_application_starts_and_understands_the_server() {
        answer("/put", 200, "");
        answer("/get", 200, "{\"key\":\"b\",\"value\":\"2\"}");
        answer("/range", 200, "[{\"key\":\"a\",\"value\":\"1\"},{\"key\":\"b\",\"value\":\"2\"}]");
        answer("/delete", 200, "");
        answer("/health", 200, "{\"status\":\"ok\",\"engine\":\"v3\"}");

        app.run(context -> {
            var btree = context.getBean(BTreeService.class);
            btree.put("a", "1");
            assertThat(btree.get("a")).contains("1"); // from the cache
            assertThat(btree.get("b")).contains("2"); // from the server
            assertThat(btree.range("a", "b")).containsExactly(
                    new BTreeClient.KeyValue("a", "1"), new BTreeClient.KeyValue("b", "2"));
            btree.delete("a");
            assertThat(btree.health().getStatus()).isEqualTo(Status.UP);
            assertThat(btree.health().getDetails())
                    .containsEntry("engine", "v3")
                    .containsEntry("readsFromCache", "1 of 2");
        });
    }

    @Test
    void a_404_is_no_record_and_every_other_error_is_an_error() {
        answer("/get", 404, "");
        answer("/put", 400, "a record can have 1017 bytes here, and this one has 5001");
        answer("/health", 500, "an earlier write failed");

        app.run(context -> {
            var btree = context.getBean(BTreeService.class);
            assertThat(btree.get("missing")).isEmpty();
            assertThatThrownBy(() -> btree.put("a", "long"))
                    .isInstanceOf(RestClientException.class)
                    .hasMessageContaining("this one has 5001");
            assertThat(btree.health().getStatus()).isEqualTo(Status.DOWN);
        });
    }
}
