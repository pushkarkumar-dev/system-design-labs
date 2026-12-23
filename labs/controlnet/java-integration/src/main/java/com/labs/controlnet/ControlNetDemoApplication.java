package com.labs.controlnet;

import com.labs.controlnet.ControlNetClient.Control;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.util.List;

/**
 * Draws a box, and asks for a red and a blue one in the same place.
 *
 * Start the server first, in labs/controlnet:
 *   python -m src.server --port 8000
 *
 * Then run this, in labs/controlnet/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class ControlNetDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(ControlNetDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(ControlNetClient controlNet) {
        return args -> {
            System.out.println("drawings the server can read: " + controlNet.kinds());

            var box = new BufferedImage(16, 16, BufferedImage.TYPE_BYTE_GRAY);
            var pen = box.createGraphics();
            pen.setColor(Color.WHITE);
            pen.drawRect(2, 3, 6, 6);
            pen.dispose();

            var drawing = List.of(Control.of("outline", box, 1.0));
            print("red, no drawing", controlNet.generate("red", 1, List.of()));
            print("red, with the box", controlNet.generate("red", 1, drawing));
            print("blue, with the box", controlNet.generate("blue", 1, drawing));
        };
    }

    /** One letter for each pixel. A strong colour gives a letter, grey a dot. */
    private static void print(String title, BufferedImage picture) {
        System.out.println(title);
        for (int y = 0; y < picture.getHeight(); y++) {
            var line = new StringBuilder("  ");
            for (int x = 0; x < picture.getWidth(); x++) {
                line.append(letter(new Color(picture.getRGB(x, y)))).append(' ');
            }
            System.out.println(line);
        }
    }

    private static char letter(Color pixel) {
        int r = pixel.getRed(), g = pixel.getGreen(), b = pixel.getBlue();
        int strongest = Math.max(r, Math.max(g, b));
        if (strongest - Math.min(r, Math.min(g, b)) < 90) return '.';
        return strongest == r ? 'R' : strongest == g ? 'G' : 'B';
    }
}
