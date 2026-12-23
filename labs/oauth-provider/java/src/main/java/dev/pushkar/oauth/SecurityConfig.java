package dev.pushkar.oauth;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Two of the three checks are in application.yml: who made the token, and for whom. This is the
 * third one: what it allows. Spring turns each word of the scope into an authority "SCOPE_...".
 */
@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain whatATokenAllows(HttpSecurity http) throws Exception {
        return http
                .authorizeHttpRequests(request -> request
                        .requestMatchers(HttpMethod.GET, "/photos").hasAuthority("SCOPE_photos:read")
                        .requestMatchers(HttpMethod.DELETE, "/photos/*").hasAuthority("SCOPE_photos:delete")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(api -> api.jwt(Customizer.withDefaults()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .build();
    }
}
