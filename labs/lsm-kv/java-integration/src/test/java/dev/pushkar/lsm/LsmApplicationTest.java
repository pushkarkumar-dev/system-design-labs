package dev.pushkar.lsm;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Status;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class LsmApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(LsmAutoConfiguration.class))
                .withPropertyValues("lsm.base-url=http://127.0.0.1:" + server.getAddress().getPort());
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
    void the_application_starts_and_understands_the_server() {
        answer("/put", 200, "");
        answer("/get", 200, "{\"key\":\"user:1\",\"value\":\"ana\"}");
        answer("/delete", 200, "");
        answer("/health", 200, "{\"status\":\"ok\",\"files\":[\"5-5.sst\",\"1-4.sst\"]}");

        app.run(context -> {
            var lsm = context.getBean(LsmService.class);
            assertThat(lsm.get("user:1")).contains("ana");
            lsm.put("user:1", "ana maria");
            assertThat(lsm.get("user:1")).contains("ana maria");
            lsm.delete("user:1");
            assertThat(lsm.health().getStatus()).isEqualTo(Status.UP);
            assertThat(lsm.health().getDetails())
                    .containsEntry("files", List.of("5-5.sst", "1-4.sst"))
                    .containsEntry("readsFromCache", "1 of 2");
        });
    }

    @Test
    void a_missing_key_is_empty_and_a_broken_store_is_an_error() {
        answer("/put", 500, "");
        answer("/get", 404, "");
        answer("/health", 503, "{\"status\":\"failed\",\"files\":[]}");

        app.run(context -> {
            var lsm = context.getBean(LsmService.class);
            assertThat(lsm.get("user:1")).isEmpty();
            assertThatThrownBy(() -> lsm.put("user:1", "ana")).isInstanceOf(RestClientException.class);
            assertThat(lsm.health().getStatus()).isEqualTo(Status.DOWN);
        });
    }
}
