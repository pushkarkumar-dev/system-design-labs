package dev.pushkar.tsdb;

import com.sun.net.httpserver.HttpServer;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.micrometer.metrics.autoconfigure.CompositeMeterRegistryAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.jvm.JvmMetricsAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.MetricsAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.export.simple.SimpleMetricsExportAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class TsdbApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private final Map<String, String> requests = new ConcurrentHashMap<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(TsdbAutoConfiguration.class, MetricsAutoConfiguration.class,
                        CompositeMeterRegistryAutoConfiguration.class, SimpleMetricsExportAutoConfiguration.class,
                        JvmMetricsAutoConfiguration.class))
                .withPropertyValues("tsdb.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, String json) {
        server.createContext(path, exchange -> {
            requests.put(path, exchange.getRequestURI() + " "
                    + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_client_understands_the_server() {
        answer("/insert", "{\"inserted\":1,\"late\":0}");
        answer("/metrics", "[\"cpu\"]");
        answer("/query", "[{\"timestamp\":60000,\"value\":1.0},{\"timestamp\":70000,\"value\":3.0}]");
        answer("/chart", "{\"bars\":[{\"timestamp\":60000,\"count\":2,\"average\":2.0,\"min\":1.0,\"max\":3.0}],\"read\":1}");

        app.run(context -> {
            var tsdb = context.getBean(TsdbClient.class);
            assertThat(tsdb.insert(List.of(new TsdbClient.NewPoint("cpu", 60_000, 1))).inserted()).isEqualTo(1);
            assertThat(requests.get("/insert"))
                    .isEqualTo("/insert [{\"metric\":\"cpu\",\"timestamp\":60000,\"value\":1.0}]");

            assertThat(tsdb.query("a{b=c d}", 0, 99)).extracting(TsdbClient.Point::value).containsExactly(1.0, 3.0);
            assertThat(requests.get("/query")).startsWith("/query?metric=a%7Bb%3Dc%20d%7D&start=0&end=99");

            assertThat(tsdb.chart("cpu", 0, 99, 60_000).bars())
                    .containsExactly(new TsdbClient.Bar(60_000, 2, 2, 1, 3));
            assertThat(tsdb.metrics()).containsExactly("cpu");
        });
    }

    /** The registry has to be there before Boot decides that it needs one of its own. */
    @Test
    void the_metrics_of_the_jvm_go_to_the_server_when_the_application_ends() {
        answer("/insert", "{\"inserted\":1,\"late\":0}");

        app.run(context -> assertThat(context.getBean(MeterRegistry.class)).isInstanceOf(TsdbMicrometerRegistry.class));

        assertThat(requests.get("/insert")).contains("\"metric\":\"jvm.memory.used{area=heap,");
    }
}
