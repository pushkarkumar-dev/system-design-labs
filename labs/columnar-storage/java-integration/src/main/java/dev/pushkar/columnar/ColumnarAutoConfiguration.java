package dev.pushkar.columnar;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Spring Boot auto-configuration for the Parquet file of the orders.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * An application can replace the bean by declaring its own.
 */
@AutoConfiguration
@EnableConfigurationProperties(ColumnarProperties.class)
public class ColumnarAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public OrderFile orderFile(ColumnarProperties props) {
        return new OrderFile(props.file(), props.groupSize().toBytes());
    }
}
