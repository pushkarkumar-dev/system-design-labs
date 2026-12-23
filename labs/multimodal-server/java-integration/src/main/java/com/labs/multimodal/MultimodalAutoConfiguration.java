package com.labs.multimodal;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/** With this module on the classpath, an application can inject {@link MultimodalClient}. */
@AutoConfiguration
@EnableConfigurationProperties(MultimodalProperties.class)
public class MultimodalAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public MultimodalClient multimodalClient(MultimodalProperties properties) {
        return new MultimodalClient(properties.baseUrl());
    }
}
