package com.labs.controlnet;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.web.client.RestClient;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;

/**
 * Client for the lab's server (src/server.py).
 *
 * <p>Pictures travel as PNG in base64. Jackson turns a {@code byte[]} into
 * base64 and back by itself, so there is nothing to encode by hand.
 */
public class ControlNetClient {

    private final RestClient http;

    public ControlNetClient(RestClient http) {
        this.http = http;
    }

    /** The word says what, the drawings say where. The same seed gives the same picture again. */
    public BufferedImage generate(String word, int seed, List<Control> controls) {
        return http.post().uri("/generate")
                .body(new GenerateRequest(word, seed, controls))
                .retrieve().body(Generated.class).image();
    }

    /** The kinds of drawings that the server has a ControlNet for. */
    public List<String> kinds() {
        return http.get().uri("/controls").retrieve().body(new ParameterizedTypeReference<>() {});
    }

    /** @param scale how much the drawing counts: 1 as trained, 0 not at all */
    public record Control(String kind, byte[] drawing, double scale) {

        public static Control of(String kind, BufferedImage drawing, double scale) {
            var png = new ByteArrayOutputStream();
            try {
                ImageIO.write(drawing, "png", png);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
            return new Control(kind, png.toByteArray(), scale);
        }
    }

    record GenerateRequest(String word, int seed, List<Control> controls) {}

    record Generated(byte[] picture) {
        BufferedImage image() {
            try {
                return ImageIO.read(new ByteArrayInputStream(picture));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
    }
}
