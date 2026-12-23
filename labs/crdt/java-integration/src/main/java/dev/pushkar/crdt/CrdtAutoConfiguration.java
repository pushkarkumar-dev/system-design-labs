package dev.pushkar.crdt;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives the application a {@link ShoppingList} of its own and a {@link ListClient} to sync it.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(CrdtProperties.class)
public class CrdtAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public ShoppingList shoppingList(CrdtProperties props) {
        return new ShoppingList(props.phone());
    }

    @Bean
    @ConditionalOnMissingBean
    public ListClient listClient(CrdtProperties props) {
        return new ListClient(props.baseUrl());
    }
}
