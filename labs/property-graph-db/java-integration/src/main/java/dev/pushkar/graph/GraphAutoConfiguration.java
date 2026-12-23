package dev.pushkar.graph;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link GraphClient}, unless it has one of its own.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 */
@AutoConfiguration
@EnableConfigurationProperties(GraphProperties.class)
public class GraphAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public GraphClient graphClient(GraphProperties props) {
        return new GraphClient(props.baseUrl());
    }
}
