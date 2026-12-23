package dev.pushkar.quantizer;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on the classpath can inject {@link QuantizerClient}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Component scanning does not find it: Spring Boot leaves auto-configurations out there.
 */
@AutoConfiguration
@EnableConfigurationProperties(QuantizerProperties.class)
public class QuantizerAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public QuantizerClient quantizerClient(QuantizerProperties props) {
        return new QuantizerClient(props.baseUrl());
    }
}
