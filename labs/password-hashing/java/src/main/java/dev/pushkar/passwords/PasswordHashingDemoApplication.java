package dev.pushkar.passwords;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.Map;

/** Opens the table of the Go server. Sign up there, start this app, and log in here: curl -u ana localhost:8083/me */
@SpringBootApplication
public class PasswordHashingDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(PasswordHashingDemoApplication.class, args);
    }

    @RestController
    static class Me {

        private final PasswordUpgradeService users;

        Me(PasswordUpgradeService users) {
            this.users = users;
        }

        @GetMapping("/me")
        Map<String, String> me(Principal user) {
            return Map.of("name", user.getName(), "row", users.markOf(user.getName()));
        }
    }
}
