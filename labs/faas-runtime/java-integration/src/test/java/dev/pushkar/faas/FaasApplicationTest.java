package dev.pushkar.faas;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.http.HttpTimeoutException;
import java.util.concurrent.atomic.AtomicInteger;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the wiring of the application against a small server that gives the
 * answers of this lab's server, copied from a real run.
 */
class FaasApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private volatile String body;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(FaasAutoConfiguration.class))
                .withPropertyValues("faas.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String type, String text) {
        server.createContext(path, exchange -> {
            body = new String(exchange.getRequestBody().readAllBytes(), UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, text.length());
            try (var out = exchange.getResponseBody()) {
                out.write(text.getBytes(UTF_8));
            }
        });
    }

    @Test
    void it_calls_a_function_and_reads_the_counters() {
        answer("/invoke/primes", 200, "text/plain; charset=utf-8", "7 is a prime, ticket 2800796450");
        answer("/stats/primes", 200, "application/json", """
                {"calls":23,"cold":8,"crashes":1,"dollars":0.0000240167055,"gbSeconds":1.1649999999999998,"open":6,"restored":0,"timeouts":1,"warm":15}""");
        app.run(context -> {
            var faas = context.getBean(FaasClient.class);
            assertThat(faas.invoke("primes", "7")).isEqualTo("7 is a prime, ticket 2800796450");
            assertThat(body).isEqualTo("7");
            assertThat(faas.stats("primes")).isEqualTo(new FaasClient.Stats(23, 8, 0, 15, 1, 1, 6, 1.1649999999999998, 0.0000240167055));
        });
    }

    @Test
    void a_function_that_hangs_or_crashes_is_an_exception() {
        answer("/invoke/hang", 504, "text/plain", "faas: the call took too long");
        answer("/invoke/crash", 502, "text/plain", "faas: the function crashed");
        app.run(context -> {
            var faas = context.getBean(FaasClient.class);
            assertThatThrownBy(() -> faas.invoke("hang", "")).isInstanceOf(HttpServerErrorException.GatewayTimeout.class);
            assertThatThrownBy(() -> faas.invoke("crash", "")).isInstanceOf(HttpServerErrorException.BadGateway.class);
        });
    }

    @Test
    void it_does_not_wait_for_ever() {
        server.createContext("/invoke/never", exchange -> {}); // no answer
        app.withPropertyValues("faas.timeout=100ms").run(context ->
                assertThatThrownBy(() -> context.getBean(FaasClient.class).invoke("never", ""))
                        .isInstanceOf(ResourceAccessException.class)
                        .hasRootCauseInstanceOf(HttpTimeoutException.class));
    }

    /** Half an answer is an error, and the call is not sent again: the function has run already. */
    @Test
    void a_broken_answer_is_an_error() {
        var calls = new AtomicInteger();
        server.createContext("/invoke/primes", exchange -> {
            calls.incrementAndGet();
            exchange.sendResponseHeaders(200, 100);
            exchange.getResponseBody().write("7 is".getBytes());
            exchange.getResponseBody().flush();
            exchange.close(); // the connection breaks in the middle
        });
        app.run(context -> {
            assertThatThrownBy(() -> context.getBean(FaasClient.class).invoke("primes", "7"))
                    .isInstanceOf(RestClientException.class);
            assertThat(calls).hasValue(1);
        });
    }

    /** What Spring does around a photo: stop all beans, then start them again. */
    @Test
    void the_java_function_gets_new_random_numbers_after_a_photo() {
        try (var context = new AnnotationConfigApplicationContext(PrimesFunction.class)) {
            var primes = context.getBean(PrimesFunction.class);
            assertThat(primes.apply("7")).startsWith("7 is a prime, ticket ");
            assertThat(primes.apply("9")).startsWith("9 is not a prime, ticket ");

            context.stop();
            assertThatThrownBy(() -> primes.apply("7")).isInstanceOf(NullPointerException.class); // nothing secret is left

            context.start();
            assertThat(primes.apply("7")).startsWith("7 is a prime, ticket ");
        }
    }
}
