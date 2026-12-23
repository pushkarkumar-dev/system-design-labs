package dev.pushkar.ws;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.net.URI;
import java.time.Duration;

/** Where the Go gateway is, and how long the handshake may take. */
@ConfigurationProperties(prefix = "ws-gateway")
public record WsGatewayProperties(
        @DefaultValue("ws://127.0.0.1:8080/ws") URI url,
        @DefaultValue("5s") Duration timeout
) {}
