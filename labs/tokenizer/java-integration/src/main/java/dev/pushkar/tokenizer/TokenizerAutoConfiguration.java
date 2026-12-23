package dev.pushkar.tokenizer;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on the classpath can inject {@link TokenizerService}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(TokenizerProperties.class)
public class TokenizerAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public TokenizerClient tokenizerClient(TokenizerProperties props) {
        return new TokenizerClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public TokenizerService tokenizerService(TokenizerClient client, TokenizerProperties props) {
        return new TokenizerService(client, props);
    }
}
