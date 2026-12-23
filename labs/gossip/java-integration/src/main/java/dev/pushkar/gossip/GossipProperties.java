package dev.pushkar.gossip;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Settings, read from {@code application.yml}:
 *
 * <pre>{@code
 * gossip:
 *   base-url: http://localhost:8080
 *   poll-interval: PT2S
 *   min-live-ratio: 0.5
 * }</pre>
 *
 * @param pollInterval how often to ask for the list. Written like PT2S, because
 *                     {@code @Scheduled} reads it too
 * @param minLiveRatio the part of the members that has to be alive
 */
@ConfigurationProperties(prefix = "gossip")
public record GossipProperties(String baseUrl, Duration pollInterval, Double minLiveRatio) {

    /** Defaults for everything that is not in the file. */
    public GossipProperties {
        if (baseUrl == null)      baseUrl = "http://localhost:8080";
        if (pollInterval == null) pollInterval = Duration.ofSeconds(2);
        if (minLiveRatio == null) minLiveRatio = 0.5;
    }
}
