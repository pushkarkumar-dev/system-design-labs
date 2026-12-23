package dev.pushkar.embedding;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** The real Spring wiring against a small server that plays the Python one. */
@SpringBootTest(classes = EmbeddingClientTest.App.class)
class EmbeddingClientTest {

    @org.springframework.boot.autoconfigure.SpringBootApplication(scanBasePackages = "none")
    static class App {
    }

    private static final List<String> REQUESTS = new ArrayList<>();
    private static volatile String model = "all-MiniLM-L6-v2";
    private static HttpServer server;

    @Autowired
    private EmbeddingClient index;

    @BeforeAll
    static void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/embeddings", exchange -> {
            var asked = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            REQUESTS.add(exchange.getProtocol() + " " + asked);
            var vector = asked.contains("train") ? "[0.0, 1.0]" : "[1.0, 0.0]";
            var reply = ("{\"object\":\"list\",\"model\":\"" + model + "\",\"data\":[{\"object\":\"embedding\",\"index\":0,"
                    + "\"embedding\":" + vector + "}],\"usage\":{\"prompt_tokens\":1,\"total_tokens\":1}}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, reply.length);
            exchange.getResponseBody().write(reply);
            exchange.close();
        });
        server.start();
    }

    @AfterAll
    static void stop() {
        server.stop(0);
    }

    @DynamicPropertySource
    static void serverUrl(DynamicPropertyRegistry registry) {
        registry.add("spring.ai.openai.base-url", () -> "http://127.0.0.1:" + server.getAddress().getPort() + "/v1");
    }

    @Test
    void findsTheClosestTextAndRefusesAnotherModel() {
        model = "all-MiniLM-L6-v2";
        index.add("dog", "A puppy plays.");
        index.add("train", "The train leaves.");

        assertThat(index.search("When is the train?", 1)).containsExactly("train");
        assertThat(REQUESTS.get(0)).startsWith("HTTP/1.1").contains("\"model\":\"all-MiniLM-L6-v2\"");

        model = "all-MiniLM-L12-v2";
        assertThatThrownBy(() -> index.search("When is the train?", 1))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("all-MiniLM-L12-v2");
    }
}
