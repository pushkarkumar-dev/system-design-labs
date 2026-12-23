package dev.pushkar.transformer;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;

/** Any application with this module can inject {@link TransformerService}, or declare its own. */
@AutoConfiguration
@EnableConfigurationProperties(TransformerProperties.class)
public class TransformerAutoConfiguration {

    /**
     * Java's HTTP client first asks for HTTP/2. uvicorn does not speak it, and loses the
     * text that came with the question: every answer would be a 422.
     */
    @Bean
    public RestClientCustomizer http1() {
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        return http -> http.requestFactory(new JdkClientHttpRequestFactory(http1));
    }

    /** Spring AI has made the builder, and it already knows the address of the server. */
    @Bean
    @ConditionalOnMissingBean
    public TransformerClient transformerClient(ChatClient.Builder chat) {
        return new TransformerClient(chat.build());
    }

    @Bean
    @ConditionalOnMissingBean
    public TransformerService transformerService(
            TransformerClient client, TransformerProperties props, RestClient.Builder http,
            @Value("${spring.ai.openai.base-url}") String address
    ) {
        return new TransformerService(client, props, http.baseUrl(address).build());
    }
}
