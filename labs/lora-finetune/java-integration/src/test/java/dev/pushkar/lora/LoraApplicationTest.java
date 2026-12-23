package dev.pushkar.lora;

import com.sun.net.httpserver.HttpServer;
import dev.pushkar.lora.LoraInferenceClient.Sample;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class LoraApplicationTest {

    private final Map<String, String> received = new ConcurrentHashMap<>();
    private final List<String> upgrades = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(LoraAutoConfiguration.class))
                .withPropertyValues("lora.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            received.put(path, new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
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
    void the_client_and_the_server_use_the_same_names() {
        answer("/train", 200, "{\"customer\":\"harbour\",\"first_loss\":24.598970413208008,"
                + "\"last_loss\":0.00022678587993141264,\"trained_numbers\":512,\"frozen_numbers\":4096}");
        answer("/generate", 200, "{\"customer\":\"harbour\",\"text\":\"arr, she sails at dawn, matey.\"}");
        answer("/stats", 200, "{\"base_model\":\"toy\",\"customers\":[\"harbour\",\"plain\"],"
                + "\"passes\":7,\"words\":6,\"most_together\":1}");

        app.run(context -> {
            var lora = context.getBean(LoraInferenceClient.class);

            assertThat(lora.train("harbour", List.of(new Sample("where is it?", "at sea."))))
                    .isEqualTo(new LoraInferenceClient.Trained(
                            "harbour", 24.598970413208008, 0.00022678587993141264, 512, 4096));
            assertThat(received.get("/train")).isEqualTo(
                    "{\"customer\":\"harbour\",\"samples\":[{\"prompt\":\"where is it?\",\"answer\":\"at sea.\"}]}");

            assertThat(lora.generate("harbour", "where is it?")).isEqualTo("arr, she sails at dawn, matey.");
            assertThat(received.get("/generate")).isEqualTo("{\"customer\":\"harbour\",\"prompt\":\"where is it?\"}");

            assertThat(lora.stats())
                    .isEqualTo(new LoraInferenceClient.Stats("toy", List.of("harbour", "plain"), 7, 6, 1));
        });
    }

    /** uvicorn drops the body of a request that asks for HTTP/2, and answers "422, field required". */
    @Test
    void the_client_does_not_ask_for_http_2() {
        answer("/generate", 200, "{\"customer\":\"harbour\",\"text\":\"arr, she sails at dawn, matey.\"}");

        app.run(context -> {
            context.getBean(LoraInferenceClient.class).generate("harbour", "where is it?");
            assertThat(upgrades).isEmpty();
        });
    }

    @Test
    void a_customer_who_was_never_trained_is_an_error() {
        answer("/generate", 404, "{\"detail\":\"no customer is called 'nobody'\"}");

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(LoraInferenceClient.class).generate("nobody", "where is it?"))
                .isInstanceOf(HttpClientErrorException.NotFound.class)
                .hasMessageContaining("no customer is called"));
    }

    @Test
    void a_server_that_hangs_does_not_keep_the_thread() {
        var testIsOver = new CountDownLatch(1);
        server.createContext("/stats", exchange -> {
            try {
                testIsOver.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });

        app.withPropertyValues("lora.timeout=200ms").run(context -> assertThatThrownBy(
                () -> context.getBean(LoraInferenceClient.class).stats())
                .isInstanceOf(ResourceAccessException.class));
        testIsOver.countDown();
    }
}
