package dev.pushkar.voice;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** One call with the assistant. Sound goes out, and what the assistant does comes back. */
public final class VoiceClient implements AutoCloseable {

    private static final int CHUNK = 320;   // 10 ms: 160 samples of 2 bytes
    private final WebSocket socket;

    private VoiceClient(WebSocket socket) {
        this.socket = socket;
    }

    public static VoiceClient connect(URI server, Consumer<VoiceEvent> events) {
        var socket = HttpClient.newHttpClient().newWebSocketBuilder()
                .buildAsync(server, new Messages(events))
                .join();
        return new VoiceClient(socket);
    }

    /** Sends sound at the speed of speech. Send silence too: it is the clock of the server. */
    public void send(byte[] sound) throws InterruptedException {
        long start = System.nanoTime();
        for (int from = 0; from < sound.length; from += CHUNK) {
            var chunk = ByteBuffer.wrap(sound, from, Math.min(CHUNK, sound.length - from));
            socket.sendBinary(chunk, true).join();   // one send at a time
            long due = start + (from / CHUNK + 1) * 10_000_000L;
            TimeUnit.NANOSECONDS.sleep(due - System.nanoTime());
        }
    }

    @Override
    public void close() {
        socket.sendClose(WebSocket.NORMAL_CLOSURE, "bye").join();
    }
}
