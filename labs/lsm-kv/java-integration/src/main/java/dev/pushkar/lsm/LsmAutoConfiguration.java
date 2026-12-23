package dev.pushkar.lsm;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the LSM integration.
 *
 * <p>An application with this module on the classpath can inject {@link LsmService}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 *
 * <p>{@code @ConditionalOnMissingBean} means the app can replace either bean
 * by declaring its own.
 */
@AutoConfiguration
@EnableConfigurationProperties(LsmProperties.class)
public class LsmAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public LsmClient lsmClient(LsmProperties props) {
        return new LsmClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public LsmService lsmService(LsmClient client, LsmProperties props) {
        return new LsmService(client, props);
    }
}
