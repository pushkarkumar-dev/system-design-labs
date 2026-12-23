package dev.pushkar.gossip;

import com.sun.net.httpserver.HttpServer;
import dev.pushkar.gossip.GossipClient.Member;
import dev.pushkar.gossip.GossipClient.Status;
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

/**
 * Starts the application against a small server that gives the answers of the Go
 * node, copied from a real run. It finds what a mocked client cannot: a bean that
 * is missing, and a field with another name or type in the JSON.
 */
class GossipApplicationTest {

    private HttpServer node;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        node = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        answer("/members", """
                [{"addr":"127.0.0.1:7946","status":"alive","incarnation":0},
                 {"addr":"127.0.0.1:7947","status":"alive","incarnation":1},
                 {"addr":"127.0.0.1:7948","status":"dead","incarnation":0}]""");
        answer("/stats", """
                {"selfAddr":"127.0.0.1:7946","version":"v3","messagesSent":52,"bytesSent":3104,"sendErrors":0,
                 "memberCount":3,"aliveCount":2,"suspectCount":0,"deadCount":1}""");
        node.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(GossipAutoConfiguration.class))
                .withPropertyValues("gossip.base-url=http://127.0.0.1:" + node.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        node.stop(0);
    }

    private void answer(String path, String json) {
        node.createContext(path, exchange -> {
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_application_starts_and_understands_the_node() {
        app.run(context -> {
            var client = context.getBean(GossipClient.class);
            assertThat(client.getMembers()).containsExactly(
                    new Member("127.0.0.1:7946", Status.ALIVE, 0),
                    new Member("127.0.0.1:7947", Status.ALIVE, 1),
                    new Member("127.0.0.1:7948", Status.DEAD, 0));
            assertThat(client.getStats().bytesSent()).isEqualTo(3104);

            var service = context.getBean(ClusterHealthService.class);
            service.refreshMembers();
            assertThat(service.getLiveMembers()).hasSize(2);
        });
    }
}
