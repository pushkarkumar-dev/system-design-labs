package dev.pushkar.transformer;

import com.sun.net.httpserver.HttpServer;
import dev.pushkar.transformer.TransformerProperties.CacheProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Status;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, a wrong address, a field with another name in the JSON.
 */
class TransformerApplicationTest {

    @EnableAutoConfiguration
    static class App {}

    private final List<String> asked = new CopyOnWriteArrayList<>();
    private final List<String> upgrades = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withUserConfiguration(App.class)
                .withPropertyValues("spring.ai.openai.base-url=http://127.0.0.1:" + server.getAddress().getPort() + "/v1");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            asked.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            upgrades.addAll(exchange.getRequestHeaders().getOrDefault("Upgrade", List.of()));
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
        answer("/v1/chat/completions", 200, """
                {"id":"chatcmpl-1","object":"chat.completion","created":1700000000,"model":"transformer-lab",
                 "choices":[{"index":0,"message":{"role":"assistant","content":"ben."},"finish_reason":"length"}],
                 "usage":{"prompt_tokens":12,"completion_tokens":2,"total_tokens":14}}""");
        answer("/health", 200, """
                {"status":"ok","model_loaded":true,"checkpoint":"cafe-v2.pt"}""");

        app.run(context -> {
            assertThat(context).hasNotFailed();
            var transformer = context.getBean(TransformerService.class);

            assertThat(transformer.complete("{tea} for ben. who gets {tea}?")).isEqualTo("ben.");
            assertThat(asked.get(0))
                    .contains("\"content\":\"{tea} for ben. who gets {tea}?\"")
                    .contains("\"max_tokens\":2")
                    .contains("\"temperature\":0.0");
            assertThat(transformer.health().getStatus()).isEqualTo(Status.UP);
        });
    }

    /** uvicorn does not speak HTTP/2 and loses the body of a request that asks for it. This server would not mind. */
    @Test
    void no_request_asks_for_http_2() {
        answer("/v1/chat/completions", 503, "{}");
        answer("/health", 200, "{\"model_loaded\":true}");
        app.run(context -> {
            var transformer = context.getBean(TransformerService.class);
            assertThatThrownBy(() -> transformer.complete("who gets tea?"));
            transformer.health();
            assertThat(asked).hasSizeGreaterThan(1);
            assertThat(upgrades).isEmpty();
        });
    }

    /** 0 is a real setting, and not the same as "not set". */
    @Test
    void every_setting_can_be_left_out_and_a_temperature_of_zero_stays_zero() {
        app.withPropertyValues("transformer.temperature=0", "transformer.cache.max-entries=5").run(context -> {
            var props = context.getBean(TransformerProperties.class);
            assertThat(props.temperature()).isZero();
            assertThat(props.cache().maxEntries()).isEqualTo(5);
        });
        new ApplicationContextRunner()
                .withUserConfiguration(App.class)
                .withPropertyValues("spring.ai.openai.base-url=http://127.0.0.1:1", "spring.ai.openai.api-key=local")
                .run(context -> assertThat(context.getBean(TransformerProperties.class)).isEqualTo(
                        new TransformerProperties(2, 0, new CacheProperties(500, Duration.ofMinutes(10)))));
    }

    @Test
    void a_server_without_a_model_is_an_error_and_not_an_answer() {
        answer("/v1/chat/completions", 503, "{\"detail\":\"no model yet: run train.py first\"}");
        answer("/health", 200, "{\"status\":\"no_model\",\"model_loaded\":false,\"checkpoint\":null}");

        app.run(context -> {
            var transformer = context.getBean(TransformerService.class);
            assertThatThrownBy(() -> transformer.complete("tea for")).hasMessageContaining("503");
            assertThat(asked).hasSize(3);   // it tried three times, as application.yml says
            assertThat(transformer.health().getStatus()).isEqualTo(Status.DOWN);
        });
    }
}
