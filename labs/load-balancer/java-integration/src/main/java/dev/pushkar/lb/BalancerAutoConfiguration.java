package dev.pushkar.lb;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on its classpath can inject a
 * {@link BalancerClient}. Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(BalancerProperties.class)
public class BalancerAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public BalancerClient balancerClient(BalancerProperties props) {
        return new BalancerClient(props.url(), props.timeout());
    }
}
