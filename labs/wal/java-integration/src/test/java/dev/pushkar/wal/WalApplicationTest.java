package dev.pushkar.wal;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class WalApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(WalAutoConfiguration.class))
                .withPropertyValues("wal.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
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
        answer("/append", 200, "{\"offset\":3}");
        answer("/replay", 200, "[{\"offset\":3,\"data\":\"cGFpZCA0MA==\"}]");
        answer("/health", 200, "{\"status\":\"ok\",\"next_offset\":4}");

        app.run(context -> {
            var wal = context.getBean(WalService.class);
            assertThat(wal.append("paid 40")).isEqualTo(3);
            assertThat(wal.get(3)).isEqualTo("paid 40");
            assertThat(wal.replaySince(3)).containsExactly("paid 40");
            assertThat(wal.health().getStatus()).isEqualTo(Status.UP);
            assertThat(wal.health().getDetails())
                    .containsEntry("nextOffset", 4L)
                    .containsEntry("readsFromCache", "1 of 1");
        });
    }

    @Test
    void a_log_that_has_failed_is_an_error_and_not_an_offset() {
        answer("/append", 500, "");
        answer("/health", 503, "{\"status\":\"failed\",\"next_offset\":4}");

        app.run(context -> {
            var wal = context.getBean(WalService.class);
            assertThatThrownBy(() -> wal.append("paid 40")).isInstanceOf(RestClientException.class);
            assertThat(wal.health().getStatus()).isEqualTo(Status.DOWN);
        });
    }
}
