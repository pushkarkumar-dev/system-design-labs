package dev.pushkar.httpserver;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import dev.pushkar.httpserver.ShopClient.Item;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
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

/** The client against a small server inside the test. The Go server is not needed. */
class ShopClientTest {

    record Seen(String request, String length, String coding, int port, String body) {}

    private final List<Seen> seen = new CopyOnWriteArrayList<>();
    private final CountDownLatch end = new CountDownLatch(1);
    private HttpServer server;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            var headers = exchange.getRequestHeaders();
            seen.add(new Seen(exchange.getRequestMethod() + " " + path,
                    headers.getFirst("Content-Length"), headers.getFirst("Transfer-Encoding"),
                    exchange.getRemoteAddress().getPort(), new String(exchange.getRequestBody().readAllBytes())));
            if (path.equals("/picture/0")) {
                await();
            }
            byte[] text = path.equals("/picture/404") ? "there is none".getBytes() : "good".getBytes();
            exchange.sendResponseHeaders(path.equals("/picture/404") ? 404 : 200, text.length);
            exchange.getResponseBody().write(text);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        end.countDown();
        server.stop(0);
    }

    private void await() {
        try {
            end.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void with(java.util.function.Consumer<ShopClient> test) {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class,
                        HttpMessageConvertersAutoConfiguration.class, RestClientAutoConfiguration.class,
                        ShopAutoConfiguration.class))
                .withPropertyValues("shop.url=http://127.0.0.1:" + server.getAddress().getPort(), "shop.timeout=500ms")
                .run(context -> test.accept(context.getBean(ShopClient.class)));
    }

    @Test
    void aTextHasALength() {
        with(shop -> {
            assertThat(shop.add("milk")).isEqualTo("good");
            assertThat(seen.get(0)).extracting(Seen::request, Seen::length, Seen::coding, Seen::body)
                    .containsExactly("POST /add", "4", null, "milk");
        });
    }

    @Test
    void jsonComesInChunks() {
        with(shop -> {
            shop.add(new Item("tea", 2));
            assertThat(seen.get(0)).extracting(Seen::request, Seen::length, Seen::coding, Seen::body)
                    .containsExactly("POST /add", null, "chunked", "{\"name\":\"tea\",\"count\":2}");
        });
    }

    @Test
    void allRequestsUseOneConnection() {
        with(shop -> {
            for (int i = 1; i <= 5; i++) {
                shop.picture(i);
            }
            assertThat(seen).hasSize(5);
            assertThat(seen.stream().map(Seen::port).distinct()).hasSize(1);
        });
    }

    @Test
    void anErrorBecomesAnException() {
        with(shop -> assertThatThrownBy(() -> shop.picture(404))
                .isInstanceOfSatisfying(HttpClientErrorException.class, e -> {
                    assertThat(e.getStatusCode().value()).isEqualTo(404);
                    assertThat(e.getResponseBodyAsString()).isEqualTo("there is none");
                }));
    }

    @Test
    void aServerThatHangsDoesNotHoldUsForEver() {
        with(shop -> assertThatThrownBy(() -> shop.picture(0)).isInstanceOf(ResourceAccessException.class));
    }
}
