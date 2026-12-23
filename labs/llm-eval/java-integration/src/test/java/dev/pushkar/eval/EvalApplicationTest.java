package dev.pushkar.eval;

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

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class EvalApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private String received;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(EvalAutoConfiguration.class))
                .withPropertyValues("eval.base-url=http://127.0.0.1:" + server.getAddress().getPort());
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
        answer("/interval", 200, "{\"low\":0.0,\"high\":0.2775401687666165}");
        answer("/compare", 200, """
                {"verdict":"cannot tell",
                 "a":{"right":2,"questions":3,"share":0.6666666666666666,"low":0.2076596,"high":0.9385084},
                 "b":{"right":3,"questions":3,"share":1.0,"low":0.4384939,"high":1.0},
                 "gap":0.3333333333333333,"gap_low":-0.4,"gap_high":0.8,"luck":0.336}""");

        app.run(context -> {
            var client = context.getBean(EvalClient.class);
            assertThat(client.isHealthy()).isTrue();
            assertThat(client.interval(0, 10).high()).isBetween(0.277, 0.278);

            var verdict = client.compare(List.of(true, true, false), List.of(true, true, true));
            assertThat(received).isEqualTo("{\"a\":[true,true,false],\"b\":[true,true,true]}");
            assertThat(verdict.verdict()).isEqualTo("cannot tell");
            assertThat(verdict.a().right()).isEqualTo(2);
            assertThat(verdict.gapLow()).isEqualTo(-0.4);
            assertThat(verdict.gapHigh()).isEqualTo(0.8);
        });
    }

    @Test
    void the_first_versions_have_no_error_bars() {
        answer("/evaluate", 200, """
                {"verdict":"b is better",
                 "a":{"right":3,"questions":4,"share":0.75,"low":null,"high":null},
                 "b":{"right":4,"questions":4,"share":1.0,"low":null,"high":null},
                 "gap":0.25,"gap_low":null,"gap_high":null,"removed":0}""");

        app.run(context -> {
            var report = context.getBean(EvalClient.class).evaluate("v1");
            assertThat(received).isEqualTo("{\"version\":\"v1\"}");
            assertThat(report.verdict()).isEqualTo("b is better");
            assertThat(report.gapLow()).isNull();
        });
    }

    @Test
    void results_for_different_questions_are_an_error() {
        answer("/compare", 422, "{\"detail\":\"a and b must be results for the same questions\"}");

        app.run(context -> {
            var client = context.getBean(EvalClient.class);
            assertThatThrownBy(() -> client.compare(List.of(true), List.of(true, false)))
                    .isInstanceOf(RestClientException.class)
                    .hasMessageContaining("same questions");
        });
    }

    @Test
    void no_server_is_not_healthy() {
        server.stop(0);
        app.run(context -> assertThat(context.getBean(EvalClient.class).isHealthy()).isFalse());
    }
}
