package dev.pushkar.voice;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.net.URI;

@ConfigurationProperties("voice")
public record VoiceProperties(@DefaultValue("ws://localhost:8201/ws?version=3") URI server) {
}
