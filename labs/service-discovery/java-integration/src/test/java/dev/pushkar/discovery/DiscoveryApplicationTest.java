package dev.pushkar.discovery;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the Go
 * registry, copied from a real run, and writes down what it is asked.
 */
class DiscoveryApplicationTest {

    private static final String BOTH = """
            [{"service":"payment","id":"pay-1","addr":"10.0.0.1:8080"},{"service":"payment","id":"pay-2","addr":"10.0.0.2:8080"}]""";
    private static final Instance ONE = new Instance("payment", "pay-1", "10.0.0.1:8080");
    private static final Instance TWO = new Instance("payment", "pay-2", "10.0.0.2:8080");

    private final BlockingQueue<String> asked = new LinkedBlockingQueue<>();
    private HttpServer registry;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        registry = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        registry.createContext("/services/orders/orders-1", this::writeDown);
        registry.createContext("/services/payment", exchange -> answer(exchange, "application/json", BOTH));
        registry.createContext("/services/payment/watch", exchange -> answer(exchange, "text/event-stream",
                "data: " + BOTH + "\n\n: still here\n\ndata: []\n\n"));
        registry.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(DiscoveryAutoConfiguration.class))
                .withPropertyValues("discovery.base-url=http://127.0.0.1:" + registry.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        registry.stop(0);
    }

    private void writeDown(HttpExchange exchange) throws IOException {
        var body = new String(exchange.getRequestBody().readAllBytes(), UTF_8);
        asked.add(exchange.getRequestMethod() + " " + body);
        exchange.sendResponseHeaders(204, -1);
        exchange.close();
    }

    private static void answer(HttpExchange exchange, String type, String text) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(200, 0);
        try (var out = exchange.getResponseBody()) {
            out.write(text.getBytes(UTF_8));
        }
    }

    @Test
    void the_application_is_on_the_list_as_long_as_it_runs() {
        app.withPropertyValues("discovery.self.service=orders", "discovery.self.id=orders-1",
                "discovery.self.addr=localhost:9090", "discovery.beat=PT0.05S").run(context -> {
            for (int beat = 1; beat <= 3; beat++) {
                assertThat(asked.poll(10, TimeUnit.SECONDS)).isEqualTo("""
                        PUT {"service":"orders","id":"orders-1","addr":"localhost:9090"}""");
            }
        });

        assertThat(asked).isNotEmpty().last().isEqualTo("DELETE ");
    }

    @Test
    void an_application_that_only_calls_others_does_not_register() {
        app.run(context -> {
            assertThat(context).hasSingleBean(DiscoveryClient.class);
            assertThat(context).doesNotHaveBean(SelfRegistration.class);
        });
    }

    @Test
    void the_client_understands_the_registry() {
        app.run(context -> {
            var client = context.getBean(DiscoveryClient.class);
            assertThat(client.getInstances("payment")).containsExactly(ONE, TWO);

            var lists = new ArrayList<List<Instance>>();
            client.watch("payment", lists::add);
            assertThat(lists).containsExactly(List.of(ONE, TWO), List.of());
        });
    }

    @Test
    void a_watch_that_is_refused_is_an_error() {
        app.run(context -> assertThatThrownBy(() ->
                context.getBean(DiscoveryClient.class).watch("orders", list -> {}))
                .isInstanceOf(RestClientException.class).hasMessageContaining("404"));
    }
}
