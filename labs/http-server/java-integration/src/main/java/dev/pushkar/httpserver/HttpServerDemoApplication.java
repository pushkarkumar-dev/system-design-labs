package dev.pushkar.httpserver;

import dev.pushkar.httpserver.ShopClient.Item;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Start the server first: go run ./cmd/server -version v3
 * Then try it with -version v1, and look at the list.
 */
@SpringBootApplication
public class HttpServerDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(HttpServerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(ShopClient shop) {
        return args -> {
            System.out.println("text: " + shop.add("milk"));
            System.out.println("JSON: " + shop.add(new Item("tea", 2)));
            System.out.println("the list: " + shop.list());
            System.out.println(shop.picture(1));
        };
    }
}
