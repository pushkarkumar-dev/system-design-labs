package dev.pushkar.pubsub;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link PubSubClient} and a {@link Subscriber}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * An application that declares a bean of the same type gets its own one.
 */
@AutoConfiguration
@EnableConfigurationProperties(PubSubProperties.class)
public class PubSubAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public PubSubClient pubSubClient(PubSubProperties props) {
        return new PubSubClient(props.brokerUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public Subscriber subscriber(PubSubClient client, PubSubProperties props) {
        return new Subscriber(client, props.waitSeconds());
    }
}
