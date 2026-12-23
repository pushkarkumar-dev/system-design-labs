package dev.pushkar.rag;

import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.openai.OpenAiChatModel;
import dev.langchain4j.rag.content.retriever.ContentRetriever;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/** The four beans. Declare one of your own, and it takes the place of ours. */
@AutoConfiguration
@EnableConfigurationProperties(RagProperties.class)
public class RagAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public RagClient ragClient(RagProperties rag) {
        return new RagClient(rag.serverUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public ContentRetriever ourRetriever(RagClient client, RagProperties rag) {
        return new OurRetriever(client, rag.version(), rag.topK());
    }

    @Bean
    @ConditionalOnMissingBean
    public ChatModel chatModel(RagProperties rag) {
        return OpenAiChatModel.builder()
                .baseUrl(rag.llmUrl())
                .apiKey("not-needed") // a local server does not check it
                .modelName(rag.model())
                .temperature(0.0)
                .maxRetries(0)
                .build();
    }

    @Bean
    @ConditionalOnMissingBean
    public RagService ragService(ContentRetriever retriever, ChatModel model) {
        return new RagService(retriever, model);
    }
}
