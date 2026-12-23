package dev.pushkar.embedding;

import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/** Spring AI makes the EmbeddingModel from spring.ai.openai.*. We add the index. */
@AutoConfiguration
@EnableConfigurationProperties(EmbeddingProperties.class)
public class EmbeddingAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public EmbeddingClient embeddingClient(EmbeddingModel embeddings, EmbeddingProperties properties) {
        return new EmbeddingClient(embeddings, properties.model());
    }
}
