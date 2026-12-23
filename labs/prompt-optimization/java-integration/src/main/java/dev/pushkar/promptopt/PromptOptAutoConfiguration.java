package dev.pushkar.promptopt;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on the classpath can inject {@link PromptOptClient}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Component scanning does not find it: Spring Boot leaves auto-configurations out there.
 */
@AutoConfiguration
@EnableConfigurationProperties(PromptOptProperties.class)
public class PromptOptAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public PromptOptClient promptOptClient(PromptOptProperties props) {
        return new PromptOptClient(props.baseUrl());
    }
}
