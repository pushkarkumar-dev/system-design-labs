package dev.pushkar.faas;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;

/** Spring Boot finds this class through META-INF/spring/…AutoConfiguration.imports. */
@AutoConfiguration
@EnableConfigurationProperties(FaasProperties.class)
public class FaasAutoConfiguration {

    /**
     * Without another HTTP library, Spring uses HttpURLConnection. When the connection breaks
     * in the middle of an answer, that one takes the first half for the whole answer.
     * HttpClient throws. HTTP/1.1, because the server of the lab speaks nothing newer.
     */
    @Bean
    @ConditionalOnMissingBean
    public FaasClient faasClient(FaasProperties props) {
        var http = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build());
        http.setReadTimeout(props.timeout());
        return new FaasClient(RestClient.builder().baseUrl(props.baseUrl()).requestFactory(http).build());
    }
}
