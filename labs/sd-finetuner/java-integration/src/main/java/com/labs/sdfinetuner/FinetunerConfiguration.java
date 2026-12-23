package com.labs.sdfinetuner;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

@Configuration
public class FinetunerConfiguration {

    @Bean
    FinetunerClient finetunerClient(
            @Value("${finetuner.base-url:http://127.0.0.1:8000}") String baseUrl,
            @Value("${finetuner.timeout-seconds:20}") long seconds) {
        var timeout = Duration.ofSeconds(seconds);
        // Without a timeout a server that hangs keeps this thread for ever.
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(timeout)
                .build());
        factory.setReadTimeout(timeout);
        return new FinetunerClient(RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build());
    }
}
