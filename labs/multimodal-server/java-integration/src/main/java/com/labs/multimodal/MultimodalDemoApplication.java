package com.labs.multimodal;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;

/**
 * Asks for the four rows of the board in menu.png. Start the server first, in
 * labs/multimodal-server:  python -m uvicorn src.server:app
 * Then run this, in labs/multimodal-server/java-integration:  mvn spring-boot:run
 */
@SpringBootApplication
public class MultimodalDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(MultimodalDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(MultimodalClient client, MultimodalProperties properties) {
        return args -> {
            var png = new ClassPathResource("menu.png").getContentAsByteArray();
            for (int row = 1; row <= 4; row++) {
                var answer = client.ask(png, "What is in row " + row + "?", properties.model());
                System.out.println("row " + row + ": " + answer.text() + "   (prompt "
                        + answer.usage().prompt_tokens() + " tokens, places computed "
                        + answer.usage().places_computed() + ")");
            }
        };
    }
}
