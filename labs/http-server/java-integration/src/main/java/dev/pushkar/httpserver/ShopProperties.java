package dev.pushkar.httpserver;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param url     where the server is
 * @param timeout how long to wait for the connection, and then for an answer
 */
@ConfigurationProperties("shop")
public record ShopProperties(
        @DefaultValue("http://127.0.0.1:8080") String url,
        @DefaultValue("5s") Duration timeout) {
}
