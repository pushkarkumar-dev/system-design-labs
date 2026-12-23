package dev.pushkar.jwt;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * v3 in Spring. The checks themselves are two lines in application.yml: where the login server
 * publishes its keys, and which audience this API is. From them Spring Boot builds a decoder that
 * accepts RS256 only, finds the key by its name, and fetches the list again for an unknown name.
 */
@Configuration
public class SpringSecurityConfig {

    @Bean
    SecurityFilterChain everyRequestNeedsAToken(HttpSecurity http) throws Exception {
        return http
                .authorizeHttpRequests(request -> request.anyRequest().authenticated())
                .oauth2ResourceServer(server -> server.jwt(Customizer.withDefaults()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .build();
    }
}
