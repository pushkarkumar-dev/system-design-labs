package dev.pushkar.quantizer;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class QuantizerApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private String received;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(QuantizerAutoConfiguration.class))
                .withPropertyValues("quantizer.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            // uvicorn would lose the body of a request that asks for HTTP/2
            assertThat(exchange.getRequestHeaders()).doesNotContainKey("Upgrade");
            received = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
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
        answer("/health", 200, "{\"status\":\"ok\"}");
        answer("/quantize", 200, """
                {"version":"v0","bytes":6,"bits_per_weight":24.0,"times_smaller":1.3333333333333333,
                 "error":0.0021257887,"worst":0.0021259841,"restored":[1.0,0.007874015718698502]}""");
        answer("/compare", 200, """
                [{"version":"v2","bytes":2560,"bits_per_weight":5.0,"times_smaller":6.4,
                  "error":0.0948,"worst":0.00556}]""");

        app.run(context -> {
            var client = context.getBean(QuantizerClient.class);
            assertThat(client.isHealthy()).isTrue();

            var restored = client.quantize(List.of(1.0, 0.01), "v0").restored();
            assertThat(received).isEqualTo("{\"weights\":[1.0,0.01],\"version\":\"v0\"}");
            assertThat(restored.get(1)).isCloseTo(0.0079, within(0.0001));

            var row = client.compare(0).get(0);
            assertThat(row.bitsPerWeight()).isEqualTo(5.0);
            assertThat(row.timesSmaller()).isEqualTo(6.4);
        });
    }

    @Test
    void weights_that_do_not_fit_are_an_error() {
        answer("/quantize", 422, "{\"detail\":\"v3 cannot store weights this large\"}");

        app.run(context -> {
            var client = context.getBean(QuantizerClient.class);
            assertThatThrownBy(() -> client.quantize(List.of(1e6), "v3"))
                    .isInstanceOf(RestClientException.class)
                    .hasMessageContaining("cannot store");
        });
    }

    @Test
    void no_server_is_not_healthy() {
        server.stop(0);
        app.run(context -> assertThat(context.getBean(QuantizerClient.class).isHealthy()).isFalse());
    }
}
