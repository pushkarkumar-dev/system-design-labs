package dev.pushkar.cdn;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Makes a {@link CdnClient}, unless the application has its own.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(CdnProperties.class)
public class CdnAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public CdnClient cdnClient(CdnProperties props) {
        return new CdnClient(props.edgeUrl(), props.timeout());
    }
}
