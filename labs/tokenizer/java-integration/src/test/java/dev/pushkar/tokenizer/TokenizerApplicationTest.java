package dev.pushkar.tokenizer;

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
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class TokenizerApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private final List<String> upgrades = new CopyOnWriteArrayList<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(TokenizerAutoConfiguration.class))
                .withPropertyValues("tokenizer.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            if (exchange.getRequestHeaders().containsKey("Upgrade")) {
                upgrades.add(path);
            }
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
        answer("/encode", 200, "{\"tokens\":[279,267,33],\"token_strings\":[\"The\",\" dog\",\"!\"]}");
        answer("/decode", 200, "{\"text\":\"The dog!\"}");
        answer("/health", 200, "{\"status\":\"ok\",\"vocab_size\":400}");

        app.run(context -> {
            var tokenizer = context.getBean(TokenizerService.class);
            var result = tokenizer.tokenize("The dog!");
            assertThat(result.tokens()).containsExactly(279, 267, 33);
            assertThat(result.tokenStrings()).containsExactly("The", " dog", "!");
            assertThat(tokenizer.detokenize(result.tokens())).isEqualTo("The dog!");
            assertThat(tokenizer.health().getStatus()).isEqualTo(Status.UP);
            assertThat(tokenizer.health().getDetails()).containsEntry("vocabSize", 400);
        });
    }

    /** uvicorn answers a request that asks for HTTP/2 without its body: "422, field required". */
    @Test
    void the_client_does_not_ask_for_http_2() {
        answer("/encode", 200, "{\"tokens\":[279],\"token_strings\":[\"The\"]}");

        app.run(context -> {
            context.getBean(TokenizerClient.class).encode("The");
            assertThat(upgrades).isEmpty();
        });
    }

    @Test
    void an_error_of_the_server_is_an_exception_and_is_not_cached() {
        answer("/encode", 500, "");
        answer("/decode", 400, "{\"detail\":\"there is no token 99999\"}");
        answer("/health", 503, "");

        app.run(context -> {
            var tokenizer = context.getBean(TokenizerService.class);
            assertThatThrownBy(() -> tokenizer.tokenize("hello")).isInstanceOf(RestClientException.class);
            assertThatThrownBy(() -> tokenizer.tokenize("hello")).isInstanceOf(RestClientException.class);
            assertThat(tokenizer.cacheHits()).isEqualTo("0 of 2");
            assertThatThrownBy(() -> tokenizer.detokenize(List.of(99_999))).isInstanceOf(RestClientException.class);
            assertThat(tokenizer.health().getStatus()).isEqualTo(Status.DOWN);
        });
    }
}
