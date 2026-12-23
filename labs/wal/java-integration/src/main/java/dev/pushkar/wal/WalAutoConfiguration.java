package dev.pushkar.wal;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the WAL integration.
 *
 * <p>An application with this module on the classpath can inject {@link WalService}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 *
 * <p>{@code @ConditionalOnMissingBean} means the app can replace either bean
 * by declaring its own.
 */
@AutoConfiguration
@EnableConfigurationProperties(WalProperties.class)
public class WalAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public WalClient walClient(WalProperties props) {
        return new WalClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public WalService walService(WalClient client, WalProperties props) {
        return new WalService(client, props);
    }
}
