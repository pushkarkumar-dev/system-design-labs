package com.labs.multimodal;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Against a small server that gives the answer of the Python server, copied from a real run. */
class MultimodalClientTest {

    private static final String REPLY = """
            {"id":"chatcmpl-1","object":"chat.completion","created":1,"model":"tiny-v3",
             "choices":[{"index":0,"finish_reason":"stop",
                         "message":{"role":"assistant","content":"DOGS"}}],
             "usage":{"prompt_tokens":19,"completion_tokens":4,"total_tokens":23,
                      "places_computed":22}}""";

    private HttpServer server;
    private ApplicationContextRunner app;
    private final List<String> bodies = new ArrayList<>();
    private final List<String> upgrades = new ArrayList<>();
    private volatile int status = 200;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            upgrades.addAll(exchange.getRequestHeaders().getOrDefault("Upgrade", List.of()));
            bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var reply = (status == 200 ? REPLY : "{\"detail\":\"row 1\"}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, reply.length);
            try (var out = exchange.getResponseBody()) {
                out.write(reply);
            }
        });
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(MultimodalAutoConfiguration.class))
                .withPropertyValues("multimodal.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void sends_the_picture_as_a_data_uri_and_reads_the_answer() {
        app.run(context -> {
            var answer = context.getBean(MultimodalClient.class).ask(new byte[] {1, 2, 3}, "row 2", "tiny-v3");
            assertThat(answer.text()).isEqualTo("DOGS");
            assertThat(answer.usage().places_computed()).isEqualTo(22);
            assertThat(bodies.get(0)).contains("data:image/png;base64,AQID", "\"model\":\"tiny-v3\"");
            assertThat(upgrades).isEmpty();      // uvicorn loses the body when Java asks for HTTP/2
        });
    }

    @Test
    void a_refused_request_is_an_exception() {
        status = 400;
        app.run(context -> {
            var client = context.getBean(MultimodalClient.class);
            assertThatThrownBy(() -> client.ask(new byte[] {1}, "hello", "tiny-v3"))
                    .isInstanceOf(HttpClientErrorException.class);
        });
    }
}
