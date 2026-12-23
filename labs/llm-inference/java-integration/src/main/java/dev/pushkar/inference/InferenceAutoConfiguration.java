package dev.pushkar.inference;

import okhttp3.ResponseBody;
import okio.ForwardingSource;
import okio.Okio;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.http.okhttp.OpenAiHttpClientBuilderCustomizer;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.RestClient;

import java.io.IOException;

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

    /**
     * Whoever cancels an answer has to hang up too. In Spring AI 2.1 the line stays open, and the
     * engine writes the rest for nobody. So here the end of the answer is the end of the call.
     */
    @Bean
    public OpenAiHttpClientBuilderCustomizer hangUp() {
        return client -> client.interceptor(chain -> {
            var answer = chain.proceed(chain.request());
            var text = answer.body();
            var line = new ForwardingSource(text.source()) {
                @Override
                public void close() throws IOException {
                    chain.call().cancel();
                    super.close();
                }
            };
            return answer.newBuilder()
                    .body(ResponseBody.create(Okio.buffer(line), text.contentType(), text.contentLength()))
                    .build();
        });
    }
}
