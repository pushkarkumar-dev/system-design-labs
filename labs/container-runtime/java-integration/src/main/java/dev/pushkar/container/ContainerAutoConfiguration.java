package dev.pushkar.container;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/** Spring Boot finds this class through META-INF/spring/…AutoConfiguration.imports. */
@AutoConfiguration
@EnableConfigurationProperties(ContainerProperties.class)
public class ContainerAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public ContainerClient containerClient(ContainerProperties props) {
        return new ContainerClient(props);
    }
}
