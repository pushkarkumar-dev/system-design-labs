package dev.pushkar.passwords;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;

@Configuration
@EnableConfigurationProperties(PasswordHashingConfig.Settings.class)
public class PasswordHashingConfig {

    @ConfigurationProperties("app")
    public record Settings(String table, Map<Integer, String> peppers) {}

    /**
     * Every row says in front which pepper it needs: {pepper1}$argon2id$... That is how Spring's
     * DelegatingPasswordEncoder marks rows anyway, so changing a pepper needs no code of our own:
     * rows with another mark still open, and count as old.
     */
    @Bean
    PasswordEncoder passwordEncoder(Settings settings) {
        TreeMap<Integer, String> peppers = new TreeMap<>(settings.peppers());
        peppers.values().removeIf(String::isBlank);
        if (peppers.isEmpty()) {
            throw new IllegalStateException("no pepper: set PEPPER_1, for example to the output of: openssl rand -hex 32");
        }
        Map<String, PasswordEncoder> encoders = new HashMap<>();
        peppers.forEach((number, hex) -> encoders.put("pepper" + number,
                new PepperingPasswordEncoder(PasswordHasherArgon2.recommended(), HexFormat.of().parseHex(hex))));
        encoders.put("bcrypt", PasswordHasherBcrypt.withCost(10)); // {bcrypt} is what Spring writes by default
        var encoder = new DelegatingPasswordEncoder("pepper" + peppers.lastKey(), encoders);
        encoder.setDefaultPasswordEncoderForMatches(PasswordHasherArgon2.recommended()); // rows without a pepper
        return encoder;
    }

    @Bean
    SecurityFilterChain everyRequestNeedsALogin(HttpSecurity http) throws Exception {
        return http
                .authorizeHttpRequests(request -> request.anyRequest().authenticated())
                .httpBasic(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .build();
    }
}
