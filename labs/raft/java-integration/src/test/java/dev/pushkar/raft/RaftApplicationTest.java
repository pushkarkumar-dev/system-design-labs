package dev.pushkar.raft;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the Go
 * server, copied from a real run. It finds what a mocked client cannot: a bean
 * that is missing, a field with another name in the JSON, a status that turns
 * into an exception.
 */
class RaftApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(RaftAutoConfiguration.class))
                .withPropertyValues(
                        "raft.node-urls=http://127.0.0.1:" + server.getAddress().getPort(),
                        "raft.command-timeout=10s");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            exchange.getRequestBody().readAllBytes();
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    private static final String LEADS =
            "{\"id\":2,\"state\":\"Leader\",\"term\":1,\"leader\":2,\"commitIndex\":3,\"lastIndex\":3,\"logLen\":3,\"isLeader\":true}";

    @Test
    void theApplicationStartsAndUnderstandsTheServer() {
        answer("/state", 200, LEADS);
        answer("/command", 200, "{\"committed\":true,\"nodeId\":2,\"value\":\"1\"}");
        answer("/log", 200, "[{\"index\":1,\"term\":1,\"command\":\"\"},{\"index\":2,\"term\":1,\"command\":\"SET x 1\",\"id\":1}]");

        app.run(context -> {
            var cluster = context.getBean(RaftClusterService.class);
            var result = cluster.execute("GET x");
            assertThat(result.committed()).isTrue();
            assertThat(result.nodeId()).isEqualTo(2);
            assertThat(result.value()).isEqualTo("1");

            var node = cluster.findLeader().orElseThrow();
            assertThat(node.getState()).isEqualTo(new RaftClient.NodeState(2, "Leader", 1, 2, 3, 3, 3, true));
            assertThat(node.getLog()).containsExactly(
                    new RaftClient.LogEntry(1, 1, ""), new RaftClient.LogEntry(2, 1, "SET x 1"));
        });
    }

    @Test
    void anAnswerWithAnErrorStatusIsReadToo() {
        answer("/state", 200, LEADS);
        answer("/command", 504, "{\"committed\":false,\"nodeId\":2,\"error\":\"unknown: it may still be carried out\"}");

        app.run(context -> assertThatThrownBy(() -> context.getBean(RaftClusterService.class).execute("SET x 1"))
                .isInstanceOf(UnknownOutcomeException.class));
    }

    @Test
    void aFollowerIsNotAnError() {
        answer("/command", 503, "{\"committed\":false,\"nodeId\":1,\"leader\":2,\"error\":\"not the leader\"}");

        app.run(context -> {
            var result = context.getBean(RaftClusterService.class).nodes().get(0).submitCommand("SET x 1");
            assertThat(result.refused()).isTrue();
            assertThat(result.leader()).isEqualTo(2);
        });
    }
}
