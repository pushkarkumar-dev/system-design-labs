package dev.pushkar.lora;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;

/**
 * An application with this module on the classpath can inject {@link LoraInferenceClient}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(LoraProperties.class)
public class LoraAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public LoraInferenceClient loraInferenceClient(LoraProperties props) {
        // Without a timeout a server that hangs keeps this thread for ever.
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(props.timeout())
                .build());
        factory.setReadTimeout(props.timeout());
        return new LoraInferenceClient(RestClient.builder()
                .baseUrl(props.baseUrl())
                .requestFactory(factory)
                .build());
    }
}
