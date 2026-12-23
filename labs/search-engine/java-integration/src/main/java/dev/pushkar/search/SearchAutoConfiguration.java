package dev.pushkar.search;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link SearchRepository}. Each bean can be replaced by one of its own.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 */
@AutoConfiguration
@EnableConfigurationProperties(SearchProperties.class)
public class SearchAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public SearchClient searchClient(SearchProperties props) {
        return new SearchClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public SearchRepository searchRepository(SearchClient client, SearchProperties props) {
        return new SearchRepository(client, props);
    }
}
