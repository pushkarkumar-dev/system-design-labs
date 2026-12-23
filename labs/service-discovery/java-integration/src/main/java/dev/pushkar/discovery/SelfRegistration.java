package dev.pushkar.discovery;

import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.client.RestClientException;

/**
 * Keeps this application on the list. It registers at the start, and again every
 * ten seconds, because an entry lives only for thirty.
 */
public class SelfRegistration {

    private static final Logger log = LoggerFactory.getLogger(SelfRegistration.class);

    private final DiscoveryClient client;
    private final Instance self;

    public SelfRegistration(DiscoveryClient client, Instance self) {
        this.client = client;
        this.self = self;
    }

    @Scheduled(fixedRateString = "${discovery.beat:PT10S}")
    public void beat() {
        try {
            client.register(self);
        } catch (RestClientException e) {
            log.warn("not registered, next try with the next beat: {}", e.getMessage());
        }
    }

    /** Spring calls this at shutdown, after the last beat. */
    public void leave() {
        try {
            client.deregister(self);
        } catch (RestClientException e) {
            log.warn("not taken out, the entry ends by itself: {}", e.getMessage());
        }
    }
}
