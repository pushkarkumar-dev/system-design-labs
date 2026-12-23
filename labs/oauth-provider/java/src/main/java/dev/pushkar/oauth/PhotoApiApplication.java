package dev.pushkar.oauth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** The photo API of v3 in Spring. It checks every token itself and asks the login server only for its key. */
@SpringBootApplication
public class PhotoApiApplication {

    public static void main(String[] args) {
        SpringApplication.run(PhotoApiApplication.class, args);
    }
}
