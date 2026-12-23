package dev.pushkar.jwt;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** The shop's API. It accepts the tokens of the Go login server (labs/jwt-library/cmd/server). */
@SpringBootApplication
public class JwtApplication {

    public static void main(String[] args) {
        SpringApplication.run(JwtApplication.class, args);
    }

    record Caller(String sub, List<String> aud, Object key) {}

    @RestController
    static class Me {
        /** Only runs when the token passed every check. */
        @GetMapping("/me")
        Caller me(@AuthenticationPrincipal Jwt token) {
            return new Caller(token.getSubject(), token.getAudience(), token.getHeaders().get("kid"));
        }
    }
}
