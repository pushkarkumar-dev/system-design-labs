package dev.pushkar.flags;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.context.annotation.Bean;

import java.util.function.Supplier;

/** The application adds one bean of its own: a {@code Supplier<User>} that says who is asking. */
@AutoConfiguration(after = JacksonAutoConfiguration.class)
public class FlagAutoConfiguration {

    @Bean
    FlagClient flagClient(@Value("${feature-flags.url:http://localhost:9090}") String url, ObjectMapper json) {
        return new FlagClient(url, json);
    }

    @Bean
    FlagListener flagListener(FlagClient client) {
        return new FlagListener(client);
    }

    @Bean
    @ConditionalOnMissingBean
    Supplier<User> currentUser() {
        return () -> User.UNKNOWN;
    }

    @Bean
    FeatureFlagAspect featureFlagAspect(FlagClient flags, Supplier<User> currentUser) {
        return new FeatureFlagAspect(flags, currentUser);
    }
}
