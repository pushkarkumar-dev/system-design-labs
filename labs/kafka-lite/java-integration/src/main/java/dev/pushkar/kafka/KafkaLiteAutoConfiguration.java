package dev.pushkar.kafka;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link KafkaLiteProducer} and a {@link KafkaLiteConsumer}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * An application that declares a bean of the same type gets its own one.
 */
@AutoConfiguration
@EnableConfigurationProperties(KafkaLiteProperties.class)
public class KafkaLiteAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public KafkaLiteProducer kafkaLiteProducer(KafkaLiteProperties props) {
        return new KafkaLiteProducer(props.baseUrl());
    }

    /** Nothing is sent here: the consumer joins its group with the first poll. */
    @Bean
    @ConditionalOnMissingBean
    public KafkaLiteConsumer kafkaLiteConsumer(KafkaLiteProperties props) {
        return new KafkaLiteConsumer(props.baseUrl(), props.groupId(), props.topic());
    }
}
