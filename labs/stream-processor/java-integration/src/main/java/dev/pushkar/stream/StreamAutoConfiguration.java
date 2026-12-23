package dev.pushkar.stream;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link StreamProcessorClient}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * An application that declares a bean of the same type gets its own one.
 */
@AutoConfiguration
@EnableConfigurationProperties(StreamProperties.class)
public class StreamAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public StreamProcessorClient streamProcessorClient(StreamProperties props) {
        return new StreamProcessorClient(props.baseUrl());
    }
}
