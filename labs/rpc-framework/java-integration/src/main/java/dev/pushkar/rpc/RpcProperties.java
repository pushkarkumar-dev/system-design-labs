package dev.pushkar.rpc;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** Where the Go server is, and how long a call may take. */
@ConfigurationProperties(prefix = "rpc")
public record RpcProperties(
        @DefaultValue("127.0.0.1") String host,
        @DefaultValue("7070") int port,
        @DefaultValue("5s") Duration timeout
) {}
