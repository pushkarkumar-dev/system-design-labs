package dev.pushkar.obs;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/** The whole application against a small server that plays the Go shop: what goes out, and what comes back. */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class TraceTest {

    private static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
    private static final String CALLER = "00f067aa0ba902b7";
    private static final int HANGS_UP = 0;

    private static final BlockingQueue<String> headers = new LinkedBlockingQueue<>();
    private static final BlockingQueue<JsonNode> pieces = new LinkedBlockingQueue<>();
    private static volatile int buyStatus = 200;
    private static volatile int spanStatus = 202;
    private static HttpServer go;

    @Autowired TestRestTemplate website;
    @Autowired ObsClient client;

    @DynamicPropertySource
    static void startGo(DynamicPropertyRegistry registry) throws IOException {
        go = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        go.createContext("/buy", exchange -> {
            headers.add(String.valueOf(exchange.getRequestHeaders().getFirst("traceparent")));
            if (buyStatus != HANGS_UP) {
                exchange.sendResponseHeaders(buyStatus, -1);
            }
            exchange.close();
        });
        go.createContext("/spans", exchange -> {
            pieces.add(new ObjectMapper().readTree(exchange.getRequestBody()));
            exchange.sendResponseHeaders(spanStatus, -1);
            exchange.close();
        });
        // copied from an answer of the real server
        go.createContext("/traces/" + TRACE, exchange -> {
            var json = """
                    [{"time":"2026-01-05T09:00:00.001Z","service":"stock","status":200,"ms":1997,
                      "trace":"%s","span":"000000000000000a","parent":"0000000000000009","own_ms":1997}]
                    """.formatted(TRACE).getBytes();
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, json.length);
            exchange.getResponseBody().write(json);
            exchange.close();
        });
        go.start();
        registry.add("obs.base-url", () -> "http://localhost:" + go.getAddress().getPort());
    }

    @AfterAll
    static void stopGo() {
        go.stop(0);
    }

    @BeforeEach
    void forget() {
        headers.clear();
        pieces.clear();
        buyStatus = 200;
        spanStatus = 202;
    }

    private ResponseEntity<String> checkout(HttpHeaders with) {
        return website.postForEntity("/checkout?customer=fay&item=cake", new HttpEntity<>(with), String.class);
    }

    private static <T> T next(BlockingQueue<T> queue) throws InterruptedException {
        var one = queue.poll(5, TimeUnit.SECONDS);
        assertThat(one).isNotNull();
        return one;
    }

    @Test
    void without_a_header_a_trace_starts_here_and_goes_on_in_go() throws Exception {
        var answer = checkout(new HttpHeaders());
        var header = next(headers).split("-");
        var piece = next(pieces);

        assertThat(answer.getStatusCode().value()).isEqualTo(200);
        assertThat(header[1]).hasSize(32).isEqualTo(answer.getHeaders().getFirst("X-Trace"));
        assertThat(piece.get("trace").asString()).isEqualTo(header[1]);
        assertThat(piece.get("span").asString()).hasSize(16).isEqualTo(header[2]);
        assertThat(piece.get("parent").isNull()).isTrue();
        assertThat(piece.get("service").asString()).isEqualTo("web");
        assertThat(piece.get("customer").asString()).isEqualTo("fay");
        assertThat(piece.get("time").asString()).matches("\\d{4}-\\d\\d-\\d\\dT.*Z");   // Go reads this, and no number
    }

    @Test
    void the_trace_of_a_caller_goes_on() throws Exception {
        var with = new HttpHeaders();
        with.set("traceparent", "00-" + TRACE + "-" + CALLER + "-01");
        checkout(with);

        var piece = next(pieces);
        assertThat(piece.get("trace").asString()).isEqualTo(TRACE);
        assertThat(piece.get("parent").asString()).isEqualTo(CALLER);
        assertThat(next(headers)).isEqualTo("00-" + TRACE + "-" + piece.get("span").asString() + "-01");
    }

    @Test
    void a_failed_purchase_leaves_a_piece_with_an_error() throws Exception {
        buyStatus = 502;
        assertThat(checkout(new HttpHeaders()).getStatusCode().value()).isEqualTo(500);
        assertThat(next(pieces).get("status").asInt()).isEqualTo(500);
    }

    @Test
    void a_connection_that_breaks_does_not_buy_twice() {
        buyStatus = HANGS_UP;
        assertThat(checkout(new HttpHeaders()).getStatusCode().value()).isEqualTo(500);
        assertThat(headers).hasSize(1);
    }

    @Test
    void customers_do_not_notice_when_the_pieces_cannot_be_sent() throws Exception {
        spanStatus = 500;
        assertThat(checkout(new HttpHeaders()).getStatusCode().value()).isEqualTo(200);
        next(pieces);
        assertThat(checkout(new HttpHeaders()).getStatusCode().value()).isEqualTo(200);
        next(pieces);
    }

    @Test
    void it_reads_the_trace_that_go_sends() {
        var stock = client.trace(TRACE).get(0);
        assertThat(stock.service()).isEqualTo("stock");
        assertThat(stock.ownMs()).isEqualTo(1997);
    }
}
