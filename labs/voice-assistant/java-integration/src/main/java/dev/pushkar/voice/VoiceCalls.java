package dev.pushkar.voice;

import org.springframework.stereotype.Component;

import java.util.function.Consumer;

/** The bean a Spring application asks for: it opens one call for each caller. */
@Component
public class VoiceCalls {

    private final VoiceProperties voice;

    public VoiceCalls(VoiceProperties voice) {
        this.voice = voice;
    }

    public VoiceClient open(Consumer<VoiceEvent> events) {
        return VoiceClient.connect(voice.server(), events);
    }
}
