package dev.pushkar.lb;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** Where the balancer is, and how long to wait for it. */
@ConfigurationProperties("balancer")
public record BalancerProperties(
        @DefaultValue("http://127.0.0.1:8080") String url,
        @DefaultValue("5s") Duration timeout) {
}
