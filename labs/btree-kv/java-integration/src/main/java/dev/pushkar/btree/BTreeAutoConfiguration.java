package dev.pushkar.btree;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the B+tree integration.
 *
 * <p>An application with this module on the classpath can inject {@link BTreeService}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 *
 * <p>{@code @ConditionalOnMissingBean} means the app can replace either bean
 * by declaring its own.
 */
@AutoConfiguration
@EnableConfigurationProperties(BTreeProperties.class)
public class BTreeAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public BTreeClient btreeClient(BTreeProperties props) {
        return new BTreeClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public BTreeService btreeService(BTreeClient client, BTreeProperties props) {
        return new BTreeService(client, props);
    }
}
