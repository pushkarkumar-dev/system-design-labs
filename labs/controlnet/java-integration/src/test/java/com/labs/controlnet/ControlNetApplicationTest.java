package com.labs.controlnet;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.labs.controlnet.ControlNetClient.Control;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that answers like the Python
 * server. It finds what a mocked client cannot: a bean that is missing, a field
 * with another name in the JSON, and a picture that is not base64.
 */
class ControlNetApplicationTest {

    private final Map<String, String> received = new ConcurrentHashMap<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withUserConfiguration(ControlNetConfiguration.class)
                .withPropertyValues("controlnet.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String json) {
        server.createContext(path, exchange -> {
            received.put(path, new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = json.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void drawings_and_pictures_arrive_as_they_were_sent() {
        var picture = new BufferedImage(16, 16, BufferedImage.TYPE_INT_RGB);
        picture.setRGB(5, 6, Color.RED.getRGB());
        var png = Base64.getEncoder().encodeToString(Control.of("outline", picture, 1).drawing());
        answer("/generate", 200, "{\"picture\":\"" + png + "\"}");
        answer("/controls", 200, "[\"outline\",\"depth\"]");

        var drawing = new BufferedImage(16, 16, BufferedImage.TYPE_BYTE_GRAY);
        drawing.setRGB(3, 4, Color.WHITE.getRGB());

        app.run(context -> {
            var controlNet = context.getBean(ControlNetClient.class);
            assertThat(controlNet.kinds()).containsExactly("outline", "depth");

            var answer = controlNet.generate("red", 7, List.of(Control.of("outline", drawing, 0.5)));
            assertThat(new Color(answer.getRGB(5, 6))).isEqualTo(Color.RED);

            var sent = new ObjectMapper().readTree(received.get("/generate"));
            assertThat(sent.get("word").asText()).isEqualTo("red");
            assertThat(sent.get("seed").asInt()).isEqualTo(7);
            var control = sent.get("controls").get(0);
            assertThat(control.get("kind").asText()).isEqualTo("outline");
            assertThat(control.get("scale").asDouble()).isEqualTo(0.5);
            var arrived = ImageIO.read(new ByteArrayInputStream(control.get("drawing").binaryValue()));
            assertThat(new Color(arrived.getRGB(3, 4))).isEqualTo(Color.WHITE);
            assertThat(new Color(arrived.getRGB(4, 4))).isEqualTo(Color.BLACK);
        });
    }

    @Test
    void a_word_that_the_model_does_not_know_is_an_error() {
        answer("/generate", 422, "{\"detail\":\"Input should be 'red', 'green' or 'blue'\"}");

        app.run(context -> assertThatThrownBy(
                () -> context.getBean(ControlNetClient.class).generate("pink", 1, List.of()))
                .isInstanceOf(HttpClientErrorException.class)
                .hasMessageContaining("Input should be"));
    }
}
