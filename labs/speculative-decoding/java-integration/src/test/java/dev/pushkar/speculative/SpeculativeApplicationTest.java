package dev.pushkar.speculative;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class SpeculativeApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private String received;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(SpeculativeAutoConfiguration.class))
                .withPropertyValues(
                        "speculative.base-url=http://127.0.0.1:" + server.getAddress().getPort(),
                        "speculative.max-tokens=12");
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
        answer("/health", 200, "{\"status\":\"ok\",\"words\":[\"the\",\"a\"]}");
        answer("/generate", 200, """
                {"text":"sits on the cat sits on the cat sits on the cat","tokens":12,
                 "target_calls":2,"draft_calls":10,"guessed":10,"kept":10,"time":3.0,"speedup":4.0}""");
        answer("/stats", 200, """
                {"requests":1,"tokens":12,"target_calls":2,"draft_calls":10,"guessed":10,"kept":10,
                 "tokens_per_call":6.0}""");

        app.run(context -> {
            var client = context.getBean(SpeculativeClient.class);
            assertThat(client.isHealthy()).isTrue();

            var answer = client.generate("the cat", "v1", 0.0, 4);
            assertThat(received).isEqualTo(
                    "{\"prompt\":\"the cat\",\"version\":\"v1\",\"max_tokens\":12,\"temperature\":0.0,\"seed\":4}");
            assertThat(answer.text()).startsWith("sits on the cat");
            assertThat(answer.targetCalls()).isEqualTo(2);
            assertThat(answer.draftCalls()).isEqualTo(10);
            assertThat(answer.speedup()).isEqualTo(4.0);

            assertThat(client.stats().tokensPerCall()).isEqualTo(6.0);
        });
    }

    @Test
    void a_word_that_the_server_does_not_know_is_an_error() {
        answer("/generate", 422, "{\"detail\":\"'zebra' is not in list\"}");

        app.run(context -> {
            var client = context.getBean(SpeculativeClient.class);
            assertThatThrownBy(() -> client.generate("the zebra", "v1", 1.0, 0))
                    .isInstanceOf(RestClientException.class)
                    .hasMessageContaining("zebra");
        });
    }

    @Test
    void no_server_is_not_healthy() {
        server.stop(0);
        app.run(context -> assertThat(context.getBean(SpeculativeClient.class).isHealthy()).isFalse());
    }
}
