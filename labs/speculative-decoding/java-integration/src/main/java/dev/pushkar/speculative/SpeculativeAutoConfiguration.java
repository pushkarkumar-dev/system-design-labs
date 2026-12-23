package dev.pushkar.speculative;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on the classpath can inject {@link SpeculativeClient}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(SpeculativeProperties.class)
public class SpeculativeAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public SpeculativeClient speculativeClient(SpeculativeProperties props) {
        return new SpeculativeClient(props);
    }
}
