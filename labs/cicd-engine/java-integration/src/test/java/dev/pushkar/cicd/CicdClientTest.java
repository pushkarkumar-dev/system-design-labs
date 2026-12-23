package dev.pushkar.cicd;

import tools.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.restclient.autoconfigure.RestClientAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the Go runner, copied from a real run. It
 * finds a bean that is missing, and a field with another name in the JSON.
 */
class CicdClientTest {

    private HttpServer go;
    private ApplicationContextRunner app;
    private volatile String received;
    private volatile String sentAs;

    @BeforeEach
    void start() throws IOException {
        go = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        go.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class,
                        HttpMessageConvertersAutoConfiguration.class, RestClientAutoConfiguration.class,
                        CicdAutoConfiguration.class))
                .withPropertyValues("cicd.runner-url=http://localhost:" + go.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        go.stop(0);
    }

    private void answer(String path, int status, String type, String body) {
        go.createContext(path, exchange -> {
            sentAs = exchange.getRequestHeaders().getFirst("Content-Type");
            received = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, bytes.length);
            try (var out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
    }

    @Test
    void a_pipeline_goes_out_with_the_names_that_go_reads() {
        answer("/pipelines", 200, "application/json", """
                {"id":"1","pipeline":"two","status":"passed","steps":[]}""");
        app.run(context -> {
            context.getBean(CicdClient.class).run(new Pipeline("two", List.of(
                    new Pipeline.Step("build", "make", Map.of("a.c", "x"), Map.of("CC", "clang"), List.of(), 5000),
                    new Pipeline.Step("ship", "cat needs/build", Map.of(), "build"))));
            assertThat(sentAs).isEqualTo("application/json"); // the runner refuses everything else
            var json = new ObjectMapper();
            assertThat(json.readTree(received)).isEqualTo(json.readTree("""
                    {"name":"two","steps":[
                      {"name":"build","command":"make","files":{"a.c":"x"},"env":{"CC":"clang"},"timeout_ms":5000},
                      {"name":"ship","command":"cat needs/build","needs":["build"],"timeout_ms":0}]}"""));
        });
    }

    @Test
    void a_failed_step_is_a_report_and_no_exception() {
        answer("/pipelines/7", 200, "application/json", """
                {"id":"7","pipeline":"shop","status":"failed","steps":[
                  {"step":"prices","status":"passed","cached":true,"output":"price=25\\n","ms":0},
                  {"step":"styles","status":"cancelled","exit":-1,"ms":5},
                  {"step":"test","status":"failed","log":"bread costs 250\\n","exit":1,"ms":6},
                  {"step":"site","status":"skipped","ms":0}]}""");
        app.run(context -> {
            var report = context.getBean(CicdClient.class).report("7");
            assertThat(report.passed()).isFalse();
            assertThat(report.steps()).extracting(Report.Result::status)
                    .containsExactly("passed", "cancelled", "failed", "skipped");
            assertThat(report.steps().get(0).cached()).isTrue();
            assertThat(report.steps().get(0).output()).isEqualTo("price=25\n");
            assertThat(report.steps().get(2).log()).isEqualTo("bread costs 250\n");
            assertThat(report.steps().get(2).exit()).isEqualTo(1);
        });
    }

    @Test
    void the_runner_says_why_it_refuses_a_pipeline() {
        answer("/pipelines", 400, "text/plain; charset=utf-8", "cycle: step \"a\" waits for itself\n");
        app.run(context -> assertThatThrownBy(() -> context.getBean(CicdClient.class)
                .run(new Pipeline("circle", List.of(new Pipeline.Step("a", "true", Map.of(), "a")))))
                .isInstanceOf(HttpClientErrorException.BadRequest.class)
                .hasMessageContaining("waits for itself"));
    }

    @Test
    void a_runner_that_hangs_does_not_block_us_for_ever() {
        go.createContext("/pipelines", exchange -> { /* no answer */ });
        app.withPropertyValues("cicd.timeout=200ms").run(context -> assertThatThrownBy(
                () -> context.getBean(CicdClient.class).run(new Pipeline("slow", List.of())))
                .isInstanceOf(ResourceAccessException.class));
    }

    @Test
    void a_connection_that_breaks_does_not_run_the_pipeline_twice() {
        var calls = new AtomicInteger();
        go.createContext("/pipelines", exchange -> {
            calls.incrementAndGet();
            exchange.close();
        });
        app.run(context -> assertThatThrownBy(
                () -> context.getBean(CicdClient.class).run(new Pipeline("ship", List.of())))
                .isInstanceOf(ResourceAccessException.class));
        assertThat(calls).hasValue(1);
    }
}
