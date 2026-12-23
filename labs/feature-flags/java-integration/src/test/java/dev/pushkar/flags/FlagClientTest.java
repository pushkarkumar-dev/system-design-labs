package dev.pushkar.flags;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.aop.AopAutoConfiguration;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Starts the application against a small server that sends the messages of the Go server, copied from a real run. */
class FlagClientTest {

    private static final String LIST = """
            event: all
            data: [{"name":"dark-mode","on":true},{"name":"new-checkout","on":false,"rules":[{"percent":30,"on":true}],"note":"one page"}]

            """;
    private static final String OFF = """
            : still here

            event: change
            data: {"time":"2026-01-05T09:02:00Z","who":"ana","name":"new-checkout","old":{"name":"new-checkout","on":false,"rules":[{"percent":30,"on":true}],"note":"one page"},"new":{"name":"new-checkout","on":false,"note":"one page"}}

            """;
    private static final String DELETED = """
            event: change
            data: {"time":"2026-01-05T09:03:00Z","who":"ana","name":"dark-mode","old":{"name":"dark-mode","on":true},"new":null}

            """;
    private static final String HANG_UP = "";
    private static final User ALICE = new User("alice", "");   // seat 49
    private static final User BOB = new User("bob", "");       // seat 27

    private final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
    private final BlockingQueue<String> edits = new LinkedBlockingQueue<>();
    private final AtomicInteger requests = new AtomicInteger();
    private final ExecutorService threads = Executors.newCachedThreadPool();
    private HttpServer go;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        go = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        go.setExecutor(threads);
        go.createContext("/flags/stream", exchange -> {
            requests.incrementAndGet();
            exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
            exchange.sendResponseHeaders(200, 0);
            try (var out = exchange.getResponseBody()) {
                for (var text = messages.take(); !text.equals(HANG_UP); text = messages.take()) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        go.createContext("/flags/new-checkout", exchange -> {
            requests.incrementAndGet();
            edits.add(exchange.getRequestMethod() + " " + exchange.getRequestHeaders().getFirst("Authorization") + " "
                    + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = "{\"name\":\"new-checkout\",\"on\":true}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        go.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class, AopAutoConfiguration.class,
                        FlagAutoConfiguration.class))
                .withPropertyValues("feature-flags.url=http://localhost:" + go.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        go.stop(0);
        threads.shutdownNow();
    }

    private static void soon(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 2000 && !what.getAsBoolean(); i++) {
            Thread.sleep(10);
        }
        assertThat(what.getAsBoolean()).isTrue();
    }

    @Test
    void a_rule_for_a_few_names_has_no_percentage() {
        messages.add("event: all\ndata: [{\"name\":\"new-checkout\",\"on\":false,\"rules\":[{\"users\":[\"alice\"],\"on\":true}]}]\n\n");
        app.run(context -> {
            var flags = context.getBean(FlagClient.class);
            assertThat(flags.on("new-checkout", ALICE)).isTrue();
            assertThat(flags.on("new-checkout", BOB)).isFalse();
        });
    }

    @Test
    void a_change_on_the_line_counts_at_once() {
        messages.add(LIST);
        app.run(context -> {
            var flags = context.getBean(FlagClient.class);
            assertThat(flags.on("new-checkout", BOB)).isTrue();
            assertThat(flags.on("new-checkout", ALICE)).isFalse();
            assertThat(flags.on("unknown", BOB)).isFalse();

            messages.add(OFF);
            soon(() -> !flags.on("new-checkout", BOB));
            messages.add(DELETED);
            soon(() -> !flags.on("dark-mode", BOB));
            assertThat(requests).hasValue(1);   // no question goes over the network
        });
    }

    @Test
    void after_a_break_it_calls_again_and_takes_the_new_list() {
        messages.add(LIST);
        app.run(context -> {
            var flags = context.getBean(FlagClient.class);
            messages.add(HANG_UP);
            assertThat(flags.on("dark-mode", BOB)).as("no line, and the old flags count").isTrue();
            messages.add("event: all\ndata: [{\"name\":\"new-checkout\",\"on\":true}]\n\n");
            soon(() -> flags.on("new-checkout", ALICE));
            assertThat(flags.on("dark-mode", BOB)).as("deleted during the break").isFalse();
        });
    }

    @Test
    void without_a_server_it_starts_with_every_flag_off() {
        go.stop(0);
        app.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context.getBean(FlagClient.class).on("dark-mode", BOB)).isFalse();
        });
    }

    @Test
    void an_edit_says_who_and_sends_only_what_changes() {
        messages.add(LIST);
        app.run(context -> {
            context.getBean(FlagClient.class).edit("new-checkout", "ana", Map.of("on", true));
            assertThat(edits.take()).isEqualTo("PATCH Basic YW5hOg== {\"on\":true}");   // ana:
        });
    }

    /** The one bean that an application adds. Spring looks at the whole type: a Supplier of a User. */
    @Configuration
    static class Shop {

        static User asking;

        @Bean
        Supplier<User> currentUser() {
            return () -> asking;
        }
    }

    static class Checkout {

        int opened;

        @FeatureFlag("new-checkout")
        public String open() {
            opened++;
            return "the new checkout";
        }
    }

    @Test
    void a_method_runs_only_for_users_who_have_the_feature() {
        messages.add(LIST);
        Shop.asking = BOB;
        app.withBean(Checkout.class).withUserConfiguration(Shop.class).run(context -> {
            var checkout = context.getBean(Checkout.class);
            assertThat(checkout.open()).isEqualTo("the new checkout");
            Shop.asking = ALICE;
            assertThatThrownBy(checkout::open).isInstanceOf(FeatureDisabledException.class).hasMessageContaining("new-checkout");
        });
    }
}
