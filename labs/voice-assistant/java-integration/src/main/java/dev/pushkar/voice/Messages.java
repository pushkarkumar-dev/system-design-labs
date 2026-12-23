package dev.pushkar.voice;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.UncheckedIOException;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.util.concurrent.CompletionStage;
import java.util.function.Consumer;

/**
 * Reads what the server sends. A WebSocket message can arrive in parts, and the next one is
 * only delivered after {@code request(1)}. After each "say" follows one message with its sound.
 */
final class Messages implements WebSocket.Listener {

    private final Consumer<VoiceEvent> events;
    private final ObjectMapper json = new ObjectMapper();
    private final StringBuilder text = new StringBuilder();
    private final ByteArrayOutputStream sound = new ByteArrayOutputStream();
    private VoiceEvent waiting;   // a "say" whose sound has not arrived yet

    Messages(Consumer<VoiceEvent> events) {
        this.events = events;
    }

    @Override
    public CompletionStage<?> onText(WebSocket socket, CharSequence part, boolean last) {
        text.append(part);
        if (last) {
            read(text.toString());
            text.setLength(0);
        }
        socket.request(1);
        return null;
    }

    @Override
    public CompletionStage<?> onBinary(WebSocket socket, ByteBuffer part, boolean last) {
        var bytes = new byte[part.remaining()];
        part.get(bytes);
        sound.writeBytes(bytes);
        if (last) {
            events.accept(new VoiceEvent(waiting.type(), waiting.at(), waiting.text(), sound.toByteArray()));
            sound.reset();
        }
        socket.request(1);
        return null;
    }

    private void read(String message) {
        try {
            JsonNode node = json.readTree(message);
            var type = node.path("type").asText();
            var words = node.path(type.equals("stop") ? "heard" : "text").asText();
            var event = new VoiceEvent(type, node.path("at").asInt(), words, new byte[0]);
            if (type.equals("say")) {
                waiting = event;
            } else {
                events.accept(event);
            }
        } catch (JsonProcessingException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    public void onError(WebSocket socket, Throwable error) {
        System.err.println("the call broke: " + error);
    }
}
