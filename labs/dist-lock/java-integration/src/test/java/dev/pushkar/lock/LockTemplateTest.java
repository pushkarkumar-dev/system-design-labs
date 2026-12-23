package dev.pushkar.lock;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.context.runner.ContextConsumer;
import org.springframework.boot.test.context.assertj.AssertableApplicationContext;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Queue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the Go server, copied
 * from a real run.
 */
class LockTemplateTest {

    private record Answer(int status, String text) {}

    private static final Answer TOKEN_7 = new Answer(200, "{\"token\":7}");
    private static final Answer BUSY = new Answer(409, "somebody has the lock\n");
    private static final Answer RELEASED = new Answer(200, "{\"ok\":true}");
    private static final Answer TOO_OLD = new Answer(409, "this token is too old: it is 7, and 8 was here already\n");

    private final List<String> asked = Collections.synchronizedList(new ArrayList<>());
    private final Queue<Answer> answers = new ArrayDeque<>();
    private HttpServer server;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            var body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            asked.add((exchange.getRequestMethod() + " " + exchange.getRequestURI() + " " + body).strip());
            var answer = answers.remove();
            var bytes = answer.text().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", answer.status() == 200 ? "application/json" : "text/plain");
            exchange.sendResponseHeaders(answer.status(), bytes.length);
            try (var out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void with(List<Answer> script, ContextConsumer<AssertableApplicationContext> test) {
        answers.addAll(script);
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(LockAutoConfiguration.class))
                .withPropertyValues("dist-lock.service-url=http://127.0.0.1:" + server.getAddress().getPort(),
                        "dist-lock.default-ttl=4s", "dist-lock.retry-attempts=3", "dist-lock.retry-delay=0ms")
                .run(test);
        assertThat(answers).as("answers that nobody has asked for").isEmpty();
    }

    private static List<Answer> script(Answer... answers) {
        return Arrays.asList(answers);
    }

    @Test
    void the_work_gets_the_token_and_the_lock_goes_back() {
        with(script(TOKEN_7, RELEASED), context -> {
            String result = context.getBean(LockTemplate.class).run("account", token -> "with token " + token);
            assertThat(result).isEqualTo("with token 7");
            assertThat(asked).containsExactly(
                    "POST /locks/account {\"token\":0,\"ttl_ms\":4000}",
                    "DELETE /locks/account {\"token\":7}");
        });
    }

    @Test
    void the_lock_goes_back_when_the_work_fails() {
        with(script(TOKEN_7, RELEASED), context -> {
            assertThatThrownBy(() -> context.getBean(LockTemplate.class).run("account", token -> {
                throw new IllegalArgumentException("no such account");
            })).isInstanceOf(IllegalArgumentException.class);
            assertThat(asked).last().isEqualTo("DELETE /locks/account {\"token\":7}");
        });
    }

    @Test
    void it_asks_again_while_somebody_else_has_the_lock() {
        with(script(BUSY, BUSY, TOKEN_7, RELEASED), context -> {
            long got = context.getBean(LockTemplate.class).run("account", token -> token);
            assertThat(got).isEqualTo(7);
            assertThat(asked).filteredOn(line -> line.startsWith("POST")).hasSize(3);
        });
    }

    @Test
    void it_gives_up_after_the_last_attempt_and_does_not_do_the_work() {
        with(script(BUSY, BUSY, BUSY), context -> {
            var worked = new ArrayList<Long>();
            assertThatThrownBy(() -> context.getBean(LockTemplate.class).run("account", token -> worked.add(token)))
                    .isInstanceOf(LockBusyException.class);
            assertThat(worked).isEmpty();
        });
    }

    @Test
    void the_database_turns_away_a_token_that_is_too_old() {
        with(script(TOKEN_7, new Answer(200, "{\"value\":100}"), TOO_OLD, new Answer(200, "{\"ok\":false}")), context -> {
            var store = context.getBean(GuardedStore.class);
            assertThatThrownBy(() -> context.getBean(LockTemplate.class).run("account", token -> {
                store.save("account", token, store.read("account", token) - 10);
                return null;
            })).isInstanceOf(LockStolenException.class).hasMessage("token 7 for account is too old");
            assertThat(asked).containsSubsequence(
                    "GET /data/account?token=7",
                    "PUT /data/account {\"token\":7,\"value\":90}");
        });
    }

    /** Another service can say 409, too. That has nothing to do with the lock. */
    @Test
    void a_409_from_somewhere_else_is_not_a_stolen_lock() {
        var elsewhere = HttpClientErrorException.create(HttpStatus.CONFLICT, "Conflict", HttpHeaders.EMPTY, new byte[0], null);
        with(script(TOKEN_7, RELEASED), context ->
                assertThatThrownBy(() -> context.getBean(LockTemplate.class).run("account", token -> {
                    throw elsewhere;
                })).isSameAs(elsewhere));
    }

    @Test
    void the_result_counts_even_if_the_lock_cannot_go_back() {
        with(script(TOKEN_7, new Answer(502, "Redis is away\n")), context -> {
            String result = context.getBean(LockTemplate.class).run("account", token -> "done");
            assertThat(result).isEqualTo("done");
        });
    }
}
