package dev.pushkar.saga;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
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
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the Go
 * coordinator, copied from a real run.
 */
class OrderClientTest {

    private static final String ORDER = "{\"id\":\"order-1\",\"price\":40}";

    private static final String UNDONE = """
            {"events":[{"order":"order-1","what":"begin","price":40},\
            {"order":"order-1","what":"done","step":"stock","receipt":"stock-1"},\
            {"order":"order-1","what":"failed","step":"card","why":"the shop says no: 80 of 100 are taken"},\
            {"order":"order-1","what":"undone","step":"card"},\
            {"order":"order-1","what":"undone","step":"stock"},\
            {"order":"order-1","what":"end","state":"undone"}],"state":"undone"}""";

    private final List<String> asked = Collections.synchronizedList(new ArrayList<>());
    private HttpServer server;
    private ApplicationContextRunner app;
    private volatile int hangUps;   // how many requests get no answer

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(SagaAutoConfiguration.class))
                .withPropertyValues("saga.pause=0ms", "saga.tries=3",
                        "saga.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(int status, String type, String text) {
        server.createContext("/orders", exchange -> {
            asked.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            if (asked.size() <= hangUps) {
                exchange.close();
                return;
            }
            send(exchange, status, type, text);
        });
    }

    private static void send(HttpExchange exchange, int status, String type, String text) throws IOException {
        var body = text.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(status, body.length);
        try (var out = exchange.getResponseBody()) {
            out.write(body);
        }
    }

    @Test
    void the_answer_says_how_the_order_ended_and_why() {
        answer(200, "application/json", UNDONE);
        app.run(context -> {
            var answer = context.getBean(OrderClient.class).place("order-1", 40);
            assertThat(answer.state()).isEqualTo("undone");
            assertThat(answer.events()).hasSize(6);
            assertThat(answer.events().get(2).why()).isEqualTo("the shop says no: 80 of 100 are taken");
            assertThat(asked).containsExactly(ORDER);
        });
    }

    @Test
    void without_an_answer_it_sends_the_same_order_again() {
        hangUps = 2;
        answer(200, "application/json", UNDONE);
        app.run(context -> {
            assertThat(context.getBean(OrderClient.class).place("order-1", 40).state()).isEqualTo("undone");
            assertThat(asked).containsExactly(ORDER, ORDER, ORDER);
        });
    }

    @Test
    void after_the_last_try_it_does_not_pretend_to_know() {
        hangUps = 99;
        answer(200, "application/json", UNDONE);
        app.run(context -> {
            assertThatThrownBy(() -> context.getBean(OrderClient.class).place("order-1", 40))
                    .isInstanceOf(ResourceAccessException.class);
            assertThat(asked).hasSize(3);
        });
    }

    @Test
    void a_number_that_belongs_to_another_order_is_an_error_at_once() {
        answer(409, "text/plain", "there is another order with this number");
        app.run(context -> {
            assertThatThrownBy(() -> context.getBean(OrderClient.class).place("order-1", 40))
                    .isInstanceOf(HttpClientErrorException.Conflict.class);
            assertThat(asked).hasSize(1);
        });
    }
}
