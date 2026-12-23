package dev.pushkar.inference;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.RestClient;

/**
 * An application with this module on the classpath can inject {@link InferenceClient}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(InferenceProperties.class)
public class InferenceAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public InferenceClient inferenceClient(ChatClient.Builder chat, RestClient.Builder http, InferenceProperties props) {
        return new InferenceClient(chat.build(), http.baseUrl(props.baseUrl()).build());
    }
}
