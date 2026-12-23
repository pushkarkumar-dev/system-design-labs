package dev.pushkar.discovery;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Spring Boot auto-configuration for the registry.
 *
 * <p>An application with this module on the classpath can inject
 * {@link DiscoveryClient}. With {@code discovery.self.id} in its settings it is
 * also on the list itself, for as long as it runs. Spring Boot finds this class
 * through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableScheduling
@EnableConfigurationProperties(DiscoveryProperties.class)
public class DiscoveryAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public DiscoveryClient discoveryClient(DiscoveryProperties props) {
        return new DiscoveryClient(props.baseUrl());
    }

    @Bean(destroyMethod = "leave")
    @ConditionalOnMissingBean
    @ConditionalOnProperty("discovery.self.id")
    public SelfRegistration selfRegistration(DiscoveryClient client, DiscoveryProperties props) {
        return new SelfRegistration(client, props.self());
    }
}
