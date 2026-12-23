package dev.pushkar.httpserver;

import java.net.http.HttpClient;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.restclient.autoconfigure.RestClientAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@AutoConfiguration(after = RestClientAutoConfiguration.class)
@EnableConfigurationProperties(ShopProperties.class)
public class ShopAutoConfiguration {

    /**
     * Java's own HttpClient keeps its connections open and uses them again. Without
     * the two times, a server that hangs would hold our threads for ever.
     */
    @Bean
    @ConditionalOnMissingBean
    ShopClient shopClient(RestClient.Builder builder, ShopProperties shop) {
        HttpClient connections = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(shop.timeout())
                .build();
        var requests = new JdkClientHttpRequestFactory(connections);
        requests.setReadTimeout(shop.timeout());
        return new ShopClient(builder.baseUrl(shop.url()).requestFactory(requests).build());
    }
}
