package dev.pushkar.ws;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.stream.IntStream;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The client against a small gateway in Java that says what the test wants. */
@Timeout(30)
@SpringBootTest(
        classes = WsGatewayClientTest.FakeGateway.class,
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "spring.main.web-application-type=servlet")
class WsGatewayClientTest {

    @Configuration
    @EnableAutoConfiguration(exclude = WsGatewayAutoConfiguration.class)
    @EnableWebSocket
    static class FakeGateway extends TextWebSocketHandler implements WebSocketConfigurer {
        final BlockingQueue<WebSocketSession> lines = new LinkedBlockingQueue<>();
        final BlockingQueue<String> said = new LinkedBlockingQueue<>();

        @Override
        public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
            registry.addHandler(this, "/ws");
        }

        @Override
        public void afterConnectionEstablished(WebSocketSession line) {
            lines.add(line);
        }

        @Override
        protected void handleTextMessage(WebSocketSession line, TextMessage message) {
            said.add(message.getPayload());
        }

        /** The next line that a phone opens, and what it asked for. */
        WebSocketSession line() throws InterruptedException {
            var line = lines.poll(10, SECONDS);
            assertThat(line).isNotNull();
            return line;
        }
    }

    @Autowired
    private FakeGateway gateway;
    @LocalServerPort
    private int port;

    private final BlockingQueue<WsGatewayClient.Event> heard = new LinkedBlockingQueue<>();
    private WsGatewayClient phone;

    @BeforeEach
    void open() {
        phone = new WsGatewayClient(properties("/ws"), heard::add);
    }

    @AfterEach
    void hangUp() throws IOException {
        phone.close();
        gateway.lines.clear();
        gateway.said.clear();
    }

    private WsGatewayProperties properties(String path) {
        return new WsGatewayProperties(URI.create("ws://127.0.0.1:" + port + path), Duration.ofSeconds(10));
    }

    private static String asked(WebSocketSession line, String name) {
        var value = UriComponentsBuilder.fromUri(line.getUri()).build().getQueryParams().getFirst(name);
        return value == null ? null : java.net.URLDecoder.decode(value, StandardCharsets.UTF_8);
    }

    private static void send(WebSocketSession line, String json) throws IOException {
        line.sendMessage(new TextMessage(json));
    }

    private WsGatewayClient.Event hears() throws InterruptedException {
        var event = heard.poll(10, SECONDS);
        assertThat(event).isNotNull();
        return event;
    }

    @Test
    void a_name_may_have_any_letter() throws Exception {
        phone.join("tea & cake", "zoë+1");
        var line = gateway.line();
        assertThat(asked(line, "room")).isEqualTo("tea & cake");
        assertThat(asked(line, "user")).isEqualTo("zoë+1");
    }

    @Test
    void it_hears_what_happens_in_the_room() throws Exception {
        phone.join("tea", "ann");
        var line = gateway.line();
        send(line, """
                {"event":"joined","number":41,"user":"ann","here":["bob","ann"]}""");
        send(line, """
                {"event":"message","number":42,"user":"bob","text":"say \\"hi\\"","something":"new"}""");
        assertThat(hears().here()).containsExactly("bob", "ann");
        assertThat(hears().text()).isEqualTo("say \"hi\"");
    }

    @Test
    void it_comes_back_with_its_token_and_its_last_number() throws Exception {
        phone.join("tea", "ann");
        var line = gateway.line();
        send(line, "{\"event\":\"token\",\"token\":\"first.x\"}");
        send(line, "{\"event\":\"joined\",\"number\":41,\"user\":\"ann\"}");
        send(line, "{\"event\":\"message\",\"number\":42,\"user\":\"bob\",\"text\":\"tea?\"}");
        send(line, "{\"event\":\"token\",\"token\":\"second.y+z\"}");
        send(line, "{\"event\":\"left\",\"number\":42,\"user\":\"bob\"}");
        for (int i = 0; i < 3; i++) hears();

        phone.comeBack();
        var next = gateway.line();
        assertThat(asked(next, "token")).isEqualTo("second.y+z");
        assertThat(asked(next, "seen")).isEqualTo("42");
        assertThat(asked(next, "room")).isNull();
    }

    @Test
    void it_does_not_say_that_it_has_seen_what_is_missing() throws Exception {
        phone.join("tea", "ann");
        var line = gateway.line();
        send(line, "{\"event\":\"token\",\"token\":\"t.x\"}");
        send(line, "{\"event\":\"joined\",\"number\":41,\"user\":\"ann\"}");
        send(line, "{\"event\":\"message\",\"number\":42,\"user\":\"bob\",\"text\":\"a\"}");
        send(line, "{\"event\":\"message\",\"number\":60,\"user\":\"bob\",\"text\":\"b\"}");
        send(line, "{\"event\":\"joined\",\"number\":60,\"user\":\"cat\"}");
        for (int i = 0; i < 4; i++) hears();

        phone.comeBack();
        assertThat(asked(gateway.line(), "seen")).isEqualTo("42");
    }

    @Test
    void many_threads_may_talk_at_once() throws Exception {
        phone.join("tea", "ann");
        gateway.line();
        var all = IntStream.range(0, 200).mapToObj(i -> CompletableFuture.runAsync(() -> {
            try {
                phone.say("message " + i);
            } catch (IOException e) {
                throw new java.io.UncheckedIOException(e);
            }
        })).toArray(CompletableFuture[]::new);
        CompletableFuture.allOf(all).get(10, SECONDS);
        for (int i = 0; i < 200; i++) assertThat(gateway.said.poll(10, SECONDS)).startsWith("message ");
    }

    @Test
    void a_closed_door_is_an_error() {
        var lost = new WsGatewayClient(properties("/nothing-here"), heard::add);
        assertThatThrownBy(() -> lost.join("tea", "ann")).isInstanceOf(IOException.class);
    }

    @Test
    void spring_makes_the_phone_and_hands_its_events_on() {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(WsGatewayAutoConfiguration.class))
                .withPropertyValues("ws-gateway.url=ws://127.0.0.1:" + port + "/ws")
                .withInitializer(context -> context.addApplicationListener(e -> {
                    if (e instanceof org.springframework.context.PayloadApplicationEvent<?> p
                            && p.getPayload() instanceof WsGatewayClient.Event event) heard.add(event);
                }))
                .run(context -> {
                    context.getBean(WsGatewayClient.class).join("tea", "ann");
                    send(gateway.line(), "{\"event\":\"message\",\"number\":1,\"user\":\"bob\",\"text\":\"tea?\"}");
                    assertThat(hears().text()).isEqualTo("tea?");
                });
    }
}
