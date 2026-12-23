package dev.pushkar.sql;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Gives an application a {@link SqlClient}, unless it has one of its own.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 */
@AutoConfiguration
@EnableConfigurationProperties(SqlProperties.class)
public class SqlAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public SqlClient sqlClient(SqlProperties props) {
        return new SqlClient(props);
    }
}
