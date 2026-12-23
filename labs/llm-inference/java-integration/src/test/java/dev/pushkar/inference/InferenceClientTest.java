package dev.pushkar.inference;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.locks.LockSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts an application against a small server that gives the answers of the Python server, copied
 * from a real run. It finds what a mocked client cannot: a bean that is missing, a wrong path,
 * and a field with another name in the JSON.
 */
class InferenceClientTest {

    /** An application that only has our module on the classpath, and not the demo. */
    @EnableAutoConfiguration
    static class App {}

    private static final String STATS =
            "{\"waiting\":2,\"running\":8,\"slots\":1024,\"slots_held\":160,\"slots_in_use\":131,"
                    + "\"passes\":57,\"tokens_read\":290,\"tokens_written\":240,\"tokens_per_second\":88.5,"
                    + "\"blocks_free\":54,\"block\":16,\"preemptions\":1}";

    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final List<Headers> headers = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private ConfigurableApplicationContext app;
    private InferenceClient engine;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new SpringApplicationBuilder(App.class)
                .run("--inference.base-url=http://127.0.0.1:" + server.getAddress().getPort(),
                        "--logging.level.org.springframework.ai=off");  // it logs the error that a test wants
        engine = app.getBean(InferenceClient.class);
    }

    @AfterEach
    void stop() {
        app.close();
        server.stop(0);
    }

    private void answer(String path, int status, String type, String body) {
        server.createContext(path, exchange -> {
            asked.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            headers.add(exchange.getRequestHeaders());
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, bytes.length);
            try (var out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
    }

    private static String event(String delta, String reason) {
        return "data: {\"id\": \"chatcmpl-1\", \"created\": 1700000000, \"model\": \"gpt2\", "
                + "\"object\": \"chat.completion.chunk\", \"choices\": [{\"index\": 0, \"delta\": "
                + delta + ", \"finish_reason\": " + reason + "}]}\n\n";
    }

    @Test
    void the_text_comes_in_pieces() {
        answer("/v1/chat/completions", 200, "text/event-stream",
                event("{\"role\": \"assistant\", \"content\": \" the\"}", "null")
                        + event("{\"role\": \"assistant\", \"content\": \" capital\"}", "null")
                        + event("{}", "\"length\"")
                        + "data: {\"id\": \"chatcmpl-1\", \"created\": 1700000000, \"model\": \"gpt2\", "
                        + "\"object\": \"chat.completion.chunk\", \"choices\": [], \"usage\": "
                        + "{\"prompt_tokens\": 2, \"completion_tokens\": 2, \"total_tokens\": 4}}\n\n"
                        + "data: [DONE]\n\n");

        assertThat(engine.stream("Paris is").collectList().block()).containsExactly(" the", " capital");
        assertThat(engine.ask("Paris is").text()).isEqualTo(" the capital");

        // What the server needs to know, with the names it knows. The old client sent maxTokens.
        assertThat(asked.get(0)).contains("\"max_tokens\":40", "\"stream\":true", "\"content\":\"Paris is\"",
                "\"stream_options\":{\"include_usage\":true}");
    }

    @Test
    void the_numbers_of_the_engine_arrive() {
        answer("/stats", 200, "application/json", STATS);

        assertThat(engine.stats()).isEqualTo(
                new InferenceClient.Stats(2, 8, 1024, 160, 131, 57, 290, 240, 88.5, 54, 1));
    }

    /** This server would not mind. The real one, uvicorn, answers 422 when somebody asks for HTTP/2. */
    @Test
    void nobody_asks_for_http_2() {
        answer("/v1/chat/completions", 200, "text/event-stream", "data: [DONE]\n\n");
        answer("/stats", 200, "application/json", STATS);

        engine.stream("Paris is").blockLast();
        engine.stats();

        assertThat(headers).hasSize(2).noneMatch(sent -> sent.containsKey("Upgrade"));
    }

    /**
     * Whoever has read enough hangs up. Otherwise the engine writes on, for nobody. The words come as
     * slowly as from a real model: with a word every 2 ms this test was green, and nobody hung up.
     */
    @Test
    void whoever_cancels_hangs_up() {
        var hungUp = new CompletableFuture<Void>();
        server.createContext("/v1/chat/completions", exchange -> {
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
            exchange.sendResponseHeaders(200, 0);
            var word = event("{\"role\": \"assistant\", \"content\": \" word\"}", "null").getBytes(StandardCharsets.UTF_8);
            try (var out = exchange.getResponseBody()) {
                for (int i = 0; i < 500; i++) {
                    out.write(word);
                    out.flush();
                    LockSupport.parkNanos(20_000_000);
                }
            } catch (IOException closed) {
                hungUp.complete(null);
            }
        });

        assertThat(engine.stream("Paris is").take(3).collectList().block()).hasSize(3);
        assertThat(hungUp).succeedsWithin(Duration.ofSeconds(2));
    }

    @Test
    void a_text_that_is_too_long_is_an_error_and_is_not_sent_again() {
        answer("/v1/chat/completions", 400, "application/json",
                "{\"detail\":\"1200 tokens and up to 40 more do not fit into 1024\"}");

        assertThatThrownBy(() -> engine.ask("a very long text")).hasMessageContaining("400");
        assertThat(asked).hasSize(1);
    }
}
