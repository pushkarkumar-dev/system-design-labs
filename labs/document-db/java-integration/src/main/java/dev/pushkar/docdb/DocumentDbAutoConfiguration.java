package dev.pushkar.docdb;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the document database.
 *
 * <p>An application with this module on the classpath can inject
 * {@link DocumentDbTemplate}. Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 *
 * <p>{@code @ConditionalOnMissingBean} means the app can replace either bean
 * by declaring its own.
 */
@AutoConfiguration(after = JacksonAutoConfiguration.class)
@EnableConfigurationProperties(DocumentDbProperties.class)
public class DocumentDbAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public DocumentDbClient documentDbClient(DocumentDbProperties props) {
        return new DocumentDbClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public DocumentDbTemplate documentDbTemplate(DocumentDbClient client, ObjectMapper json) {
        return new DocumentDbTemplate(client, json);
    }
}
