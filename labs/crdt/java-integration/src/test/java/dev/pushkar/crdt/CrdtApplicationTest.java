package dev.pushkar.crdt;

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
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Go server, copied from a real run.
 */
class CrdtApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private volatile String asked;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(CrdtAutoConfiguration.class))
                .withPropertyValues("crdt.phone=ana", "crdt.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(int status, String type, String text) {
        server.createContext("/sync", exchange -> {
            asked = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var body = text.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void a_sync_sends_the_copy_and_merges_the_answer() {
        answer(200, "application/json",
                "{\"phone\":\"server-1\",\"tags\":{\"ana:1\":\"milk\",\"ben:2\":\"eggs\"},\"seen\":{\"ana\":1,\"ben\":2}}");
        app.run(context -> {
            var list = context.getBean(ShoppingList.class);
            list.add("milk");
            assertThat(context.getBean(ListClient.class).sync(list)).isTrue();
            assertThat(asked).isEqualTo("{\"phone\":\"ana\",\"tags\":{\"ana:1\":\"milk\"},\"seen\":{\"ana\":1}}");
            assertThat(list.items()).containsExactly("eggs", "milk");
        });
    }

    @Test
    void the_list_works_while_the_server_is_away() {
        server.stop(0);
        app.run(context -> {
            var list = context.getBean(ShoppingList.class);
            list.add("milk");
            assertThat(context.getBean(ListClient.class).sync(list)).isFalse();
            assertThat(list.items()).containsExactly("milk");
        });
    }

    @Test
    void an_answer_that_gets_lost_does_no_harm() {
        var requests = new AtomicInteger();
        server.createContext("/sync", exchange -> {
            exchange.getRequestBody().readAllBytes();
            requests.incrementAndGet();
            exchange.close();
        });
        app.run(context -> {
            var list = context.getBean(ShoppingList.class);
            list.add("milk");
            assertThat(context.getBean(ListClient.class).sync(list)).isFalse();
            assertThat(requests).hasValue(1);
            assertThat(list.items()).containsExactly("milk");
        });
    }

    @Test
    void a_refused_copy_is_an_error() {
        answer(409, "text/plain", "the other phone needs a name of its own");
        app.run(context -> assertThatThrownBy(() ->
                context.getBean(ListClient.class).sync(context.getBean(ShoppingList.class)))
                .isInstanceOf(HttpClientErrorException.Conflict.class));
    }
}
