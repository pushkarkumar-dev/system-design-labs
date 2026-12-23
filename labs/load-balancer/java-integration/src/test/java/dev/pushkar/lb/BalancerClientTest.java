package dev.pushkar.lb;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** The client against a small server that answers like the Go balancer. */
@Timeout(30)
class BalancerClientTest {

    private final List<String> heard = new ArrayList<>();
    private HttpServer server;
    private String url;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        answer("/menu", 200, "A", "", 0);
        answer("/order", 502, null, "", 0);
        answer("/slow", 200, "A", "", 1000);
        answer("/admin/servers", 200, null,
                "[{\"url\":\"http://a\",\"open\":2,\"fails\":0,\"out\":false,\"testing\":false},"
                        + "{\"url\":\"http://b\",\"open\":0,\"fails\":5,\"out\":true,\"testing\":false}]", 0);
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String name, String body, long wait) {
        server.createContext(path, exchange -> {
            heard.add(exchange.getRequestMethod() + " " + path);
            try {
                Thread.sleep(wait);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            if (name != null) exchange.getResponseHeaders().add("X-Server", name);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
    }

    private BalancerClient client(Duration timeout) {
        return new BalancerClient(url, timeout);
    }

    @Test
    void saysWhichServerAnswered() {
        var answer = client(Duration.ofSeconds(5)).get("/menu");
        assertThat(answer).isEqualTo(new BalancerClient.Answer(200, "A"));
        assertThat(answer.ok()).isTrue();
    }

    @Test
    void anErrorIsAnAnswerAndIsSentOnce() {
        var answer = client(Duration.ofSeconds(5)).post("/order", "one tea");
        assertThat(answer.status()).isEqualTo(502);
        assertThat(answer.ok()).isFalse();
        assertThat(heard).containsExactly("POST /order");
    }

    @Test
    void givesUpAfterItsOwnTimeout() {
        assertThat(client(Duration.ofMillis(200)).get("/slow").status()).isZero();
    }

    @Test
    void readsHowTheServersAreDoing() {
        var servers = client(Duration.ofSeconds(5)).servers();
        assertThat(servers).extracting(BalancerClient.Server::out).containsExactly(false, true);
        assertThat(servers.get(0).open()).isEqualTo(2);
    }

    @Test
    void springBuildsTheClient() {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(BalancerAutoConfiguration.class))
                .withPropertyValues("balancer.url=" + url)
                .run(context -> assertThat(context.getBean(BalancerClient.class).get("/menu").ok()).isTrue());
    }
}
