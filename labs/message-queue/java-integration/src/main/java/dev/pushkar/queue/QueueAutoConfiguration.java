package dev.pushkar.queue;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link QueueClient} and a {@link QueueWorker}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * An application that declares a bean of the same type gets its own one.
 */
@AutoConfiguration
@EnableConfigurationProperties(QueueProperties.class)
public class QueueAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public QueueClient queueClient(QueueProperties props) {
        return new QueueClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public QueueWorker queueWorker(QueueClient client, QueueProperties props) {
        return new QueueWorker(client, props.waitSeconds());
    }
}
