package dev.pushkar.promptopt;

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
class PromptOptApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private String received;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(PromptOptAutoConfiguration.class))
                .withPropertyValues("prompt-opt.base-url=http://127.0.0.1:" + server.getAddress().getPort());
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
        answer("/optimize", 200, """
                {"prompt":{"instruction":"Which team?",
                           "demos":[{"ticket":"When do I get the refund for my tent?","team":"returns"}]},
                 "says":0.82,"truth":0.812,"trials":30,"calls":1300}""");

        app.run(context -> {
            var client = context.getBean(PromptOptClient.class);
            assertThat(client.isHealthy()).isTrue();

            var result = client.optimize("v3", 30);
            assertThat(received).isEqualTo("{\"version\":\"v3\",\"trials\":30}");
            assertThat(result.says()).isEqualTo(0.82);
            assertThat(result.truth()).isEqualTo(0.812);
            assertThat(result.calls()).isEqualTo(1300);

            answer("/answer", 200, "{\"team\":\"returns\"}");
            assertThat(client.answer(result.prompt(), "Where is my refund?")).isEqualTo("returns");
            assertThat(received).isEqualTo("""
                    {"prompt":{"instruction":"Which team?",\
                    "demos":[{"ticket":"When do I get the refund for my tent?","team":"returns"}]},\
                    "ticket":"Where is my refund?"}""");
        });
    }

    @Test
    void a_search_that_ran_out_of_calls_is_an_error() {
        answer("/optimize", 422, "{\"detail\":\"no calls left\"}");

        app.run(context -> {
            var client = context.getBean(PromptOptClient.class);
            assertThatThrownBy(() -> client.optimize("v2", 200))
                    .isInstanceOf(RestClientException.class)
                    .hasMessageContaining("no calls left");
        });
    }

    @Test
    void no_server_is_not_healthy() {
        server.stop(0);
        app.run(context -> assertThat(context.getBean(PromptOptClient.class).isHealthy()).isFalse());
    }
}
