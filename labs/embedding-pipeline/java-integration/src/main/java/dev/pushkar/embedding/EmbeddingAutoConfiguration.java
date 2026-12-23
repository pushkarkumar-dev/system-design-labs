package dev.pushkar.embedding;

import java.net.http.HttpClient;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;

/** Spring AI makes the EmbeddingModel from spring.ai.openai.*. We add the index and HTTP/1.1. */
@AutoConfiguration
@EnableConfigurationProperties(EmbeddingProperties.class)
public class EmbeddingAutoConfiguration {

    @Bean
    public RestClientCustomizer http11() {
        // the Python server has no HTTP/2
        var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        return builder -> builder.requestFactory(new JdkClientHttpRequestFactory(client));
    }

    @Bean
    @ConditionalOnMissingBean
    public EmbeddingClient embeddingClient(EmbeddingModel embeddings, EmbeddingProperties properties) {
        return new EmbeddingClient(embeddings, properties.model());
    }
}
