package dev.pushkar.vector;

import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link VectorStore}. Each bean can be replaced by one of its own.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(VectorProperties.class)
public class VectorAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public VectorClient vectorClient(VectorProperties props) {
        return new VectorClient(props);
    }

    @Bean
    @ConditionalOnMissingBean
    public EmbeddingModel embeddingModel() {
        return new WordHashEmbedding();
    }

    @Bean
    @ConditionalOnMissingBean
    public VectorStore vectorStore(VectorClient client, EmbeddingModel model) {
        return new LabVectorStore(client, model);
    }
}
