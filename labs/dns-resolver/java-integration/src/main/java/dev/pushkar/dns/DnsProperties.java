package dev.pushkar.dns;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** Where our resolver is: {@code dns-lab.*} in application.yml. */
@ConfigurationProperties(prefix = "dns-lab")
public record DnsProperties(
        @DefaultValue("127.0.0.1") String host,
        @DefaultValue("5300") int port,
        @DefaultValue("http://127.0.0.1:5380") String adminUrl,
        // The resolver itself gives up after 8 seconds and says so.
        @DefaultValue("10s") Duration timeout
) {
}
