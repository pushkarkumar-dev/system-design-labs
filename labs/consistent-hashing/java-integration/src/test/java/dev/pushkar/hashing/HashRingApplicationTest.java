package dev.pushkar.hashing;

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
 * Go server, copied from a real run. It finds what a mocked client cannot: a
 * bean that is missing, and a field with another name in the JSON.
 */
class HashRingApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(HashRingAutoConfiguration.class))
                .withPropertyValues("ring.base-url=http://127.0.0.1:" + server.getAddress().getPort());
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
        answer("/route", 200, """
                {"node":"cache.04","addr":"10.0.0.4:6379","copies":[{"node":"cache.02","addr":"10.0.0.2:6379"}]}""");
        answer("/stats", 200, """
                {"nodes":5,"keys":1,"keysPerNode":{"cache.01":0,"cache.04":1},"stdDevCV":2,"min":0,"max":1}""");
        answer("/health", 200, """
                {"nodes":5,"status":"ok"}""");

        app.run(context -> {
            var router = context.getBean(HashRingRouter.class);
            assertThat(router.routeRequest("user:42")).isEqualTo("10.0.0.4:6379");
            assertThat(router.servers("user:42")).containsExactly(
                    new HashRingClient.NodeInfo("cache.04", "10.0.0.4:6379"),
                    new HashRingClient.NodeInfo("cache.02", "10.0.0.2:6379"));
            assertThat(router.health().getStatus()).isEqualTo(Status.UP);

            var stats = context.getBean(HashRingClient.class).stats();
            assertThat(stats.stdDevCV()).isEqualTo(2);
            assertThat(stats.keysPerNode()).containsEntry("cache.01", 0);
        });
    }

    @Test
    void a_ring_without_servers_is_an_error() {
        answer("/route", 503, "");

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(HashRingRouter.class).routeRequest("user:42"))
                .isInstanceOf(RestClientException.class));
    }
}
