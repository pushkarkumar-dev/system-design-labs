package dev.pushkar.discovery;

import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Settings, read from {@code application.yml}:
 *
 * <pre>{@code
 * discovery:
 *   base-url: http://localhost:8080
 *   beat: PT10S
 *   self:
 *     service: orders
 *     id: orders-1
 *     addr: localhost:9090
 * }</pre>
 *
 * @param beat how often this application registers again. Written like PT10S,
 *             because {@code @Scheduled} reads it too
 * @param self what others find on the list. Leave it out for an application that
 *             only calls others
 */
@ConfigurationProperties(prefix = "discovery")
public record DiscoveryProperties(String baseUrl, Duration beat, Instance self) {

    /** Defaults for everything that is not in the file. */
    public DiscoveryProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
        if (beat == null)    beat = Duration.ofSeconds(10);
    }
}
