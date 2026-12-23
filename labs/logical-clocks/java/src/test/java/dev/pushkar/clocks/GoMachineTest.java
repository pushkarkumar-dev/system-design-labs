package dev.pushkar.clocks;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.HttpClientErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Talks to a small server that gives the answers of the Go server. They are
 * copied from its test, so both sides have to agree on the JSON.
 */
class GoMachineTest {

    private HttpServer server;
    private GoMachine go;
    private volatile String asked;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        go = new GoMachine("http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(int status, String type, String text) {
        server.createContext("/message", exchange -> {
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
    void the_answer_is_later_in_every_clock_but_the_one_on_the_wall() {
        answer(200, "application/json", "{\"from\":\"go\",\"text\":\"read: lunch?\",\"wall\":1000,\"lamport\":3,"
                + "\"vector\":{\"go\":2,\"java\":1},\"hybrid\":{\"wall\":1200,\"counter\":2}}");
        var log = new CausalEventLog();
        var java = new Machine("java", () -> 1200, log);

        var question = java.say("lunch?");
        var reply = go.send(question);
        java.hear(reply);
        var next = java.say("see you");

        assertThat(asked).isEqualTo("{\"from\":\"java\",\"text\":\"lunch?\",\"wall\":1200,\"lamport\":1,"
                + "\"vector\":{\"java\":1},\"hybrid\":{\"wall\":1200,\"counter\":0}}");
        assertThat(reply.wall()).isLessThan(question.wall());
        assertThat(reply.lamport()).isGreaterThan(question.lamport());
        assertThat(VectorClock.happensBefore(question.vector(), reply.vector())).isTrue();
        assertThat(question.hybrid().isLessThan(reply.hybrid())).isTrue();

        assertThat(next.lamport()).isEqualTo(5);
        assertThat(next.hybrid()).isEqualTo(new HybridLogicalClock.Timestamp(1200, 4));
        assertThat(log.getEventsInCausalOrder()).extracting(CausalEventLog.CausalEvent::payload)
                .containsExactly("lunch?", "read: lunch?", "see you");
    }

    @Test
    void a_message_from_a_clock_that_is_too_fast_is_refused() {
        answer(409, "text/plain", "the message of java is 3600000 ms ahead of the clock here, and 60000 is the limit");
        var java = new Machine("java", () -> 0, new CausalEventLog());
        assertThatThrownBy(() -> go.send(java.say("hello"))).isInstanceOf(HttpClientErrorException.Conflict.class);
    }
}
