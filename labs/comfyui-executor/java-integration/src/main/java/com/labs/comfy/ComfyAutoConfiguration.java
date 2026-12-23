package com.labs.comfy;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on the classpath can inject {@link ComfyClient}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(ComfyProperties.class)
public class ComfyAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public ComfyClient comfyClient(ComfyProperties props) {
        return new ComfyClient(props);
    }
}
