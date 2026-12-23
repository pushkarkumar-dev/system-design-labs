package dev.pushkar.hashing;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the ring.
 *
 * <p>An application with this module on the classpath can inject {@link HashRingRouter}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 *
 * <p>{@code @ConditionalOnMissingBean} means the application can replace either
 * bean by declaring its own.
 */
@AutoConfiguration
@EnableConfigurationProperties(HashRingProperties.class)
public class HashRingAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public HashRingClient hashRingClient(HashRingProperties props) {
        return new HashRingClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public HashRingRouter hashRingRouter(HashRingClient client, HashRingProperties props) {
        return new HashRingRouter(client, props);
    }
}
