package dev.pushkar.lock;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

/**
 * Gives the application a {@link LockTemplate} and the {@link GuardedStore}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(LockProperties.class)
public class LockAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public LockClient lockClient(LockProperties props) {
        return new LockClient(http(props));
    }

    @Bean
    @ConditionalOnMissingBean
    public LockTemplate lockTemplate(LockClient client, LockProperties props) {
        return new LockTemplate(client, props);
    }

    @Bean
    @ConditionalOnMissingBean
    public GuardedStore guardedStore(LockProperties props) {
        return new GuardedStore(http(props));
    }

    private static RestClient http(LockProperties props) {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(1))
                .build());
        factory.setReadTimeout(Duration.ofSeconds(2));
        return RestClient.builder().baseUrl(props.serviceUrl()).requestFactory(factory).build();
    }
}
