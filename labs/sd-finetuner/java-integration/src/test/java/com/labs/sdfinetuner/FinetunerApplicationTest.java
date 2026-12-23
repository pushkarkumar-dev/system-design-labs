package com.labs.sdfinetuner;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Python server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class FinetunerApplicationTest {

    private static final String JOB = "{\"job_id\":\"7f3a\",\"status\":\"%s\",\"step\":%d,\"steps\":400,\"loss\":%s,"
            + "\"trained_numbers\":%d,\"all_numbers\":10754,\"error\":%s}";

    private final Map<String, String> received = new ConcurrentHashMap<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withUserConfiguration(FinetunerConfiguration.class)
                .withPropertyValues("finetuner.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    /** Gives one answer after the other. The last one stays. */
    private void answer(String path, int status, String... json) {
        Queue<String> answers = new ConcurrentLinkedQueue<>(List.of(json));
        server.createContext(path, exchange -> {
            received.put(path, new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var text = answers.size() > 1 ? answers.poll() : answers.peek();
            var body = text.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void a_job_is_handed_in_and_the_client_asks_until_it_is_done() {
        answer("/train", 202, JOB.formatted("queued", 0, "null", 0, "null"));
        answer("/status/7f3a", 200,
                JOB.formatted("running", 120, "0.31", 0, "null"),
                JOB.formatted("done", 400, "0.25", 1024, "null"));

        app.run(context -> {
            var finetuner = context.getBean(FinetunerClient.class);
            var id = finetuner.train(List.of(new double[]{-1.1, 0.5}));
            assertThat(id).isEqualTo("7f3a");
            assertThat(received.get("/train")).isEqualTo("{\"pictures\":[[-1.1,0.5]]}");
            assertThat(finetuner.waitFor(id, Duration.ofSeconds(20)))
                    .isEqualTo(new FinetunerClient.Job("7f3a", "done", 400, 400, 0.25, 1024, 10754, null));
        });
    }

    @Test
    void a_job_that_failed_is_an_error() {
        answer("/status/7f3a", 200, JOB.formatted("failed", 3, "null", 0, "\"out of memory\""));

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(FinetunerClient.class).waitFor("7f3a", Duration.ofSeconds(20)))
                .hasMessage("out of memory"));
    }

    @Test
    void a_job_that_never_ends_does_not_keep_the_thread() {
        answer("/status/7f3a", 200, JOB.formatted("running", 3, "0.9", 0, "null"));

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(FinetunerClient.class).waitFor("7f3a", Duration.ZERO))
                .hasMessage("7f3a is still running"));
    }

    @Test
    void pictures_and_files() {
        answer("/draw", 200, "{\"pictures\":[[-1.1,0.02],[-1.9,0.4]]}");
        answer("/adapters", 200, "[{\"job_id\":\"7f3a\",\"size_bytes\":6100}]");

        app.run(context -> {
            var finetuner = context.getBean(FinetunerClient.class);
            assertThat(finetuner.draw("7f3a", "a sks dog", 2))
                    .containsExactly(new double[]{-1.1, 0.02}, new double[]{-1.9, 0.4});
            assertThat(received.get("/draw"))
                    .isEqualTo("{\"adapter\":\"7f3a\",\"caption\":\"a sks dog\",\"count\":2}");
            assertThat(finetuner.adapters()).containsExactly(new FinetunerClient.Adapter("7f3a", 6100));
        });
    }

    @Test
    void a_caption_with_an_unknown_word_is_an_error() {
        answer("/draw", 422, "{\"detail\":\"the toy only knows the words a, sks, dog, cat\"}");

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(FinetunerClient.class).draw(null, "a horse", 1))
                .isInstanceOf(HttpClientErrorException.class)
                .hasMessageContaining("the toy only knows"));
    }
}
