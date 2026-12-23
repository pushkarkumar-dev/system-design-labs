package dev.pushkar.cicd;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

/** Gives an application a {@link CicdClient}. Spring Boot finds this class in AutoConfiguration.imports. */
@AutoConfiguration
@EnableConfigurationProperties(CicdProperties.class)
public class CicdAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    CicdClient cicdClient(RestClient.Builder builder, CicdProperties props) {
        // with the default client, a runner that hangs ends as "Error while extracting response"
        var calls = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build());
        calls.setReadTimeout(props.timeout());   // without it, a runner that hangs would block our thread for ever
        return new CicdClient(builder.baseUrl(props.runnerUrl()).requestFactory(calls).build());
    }
}
