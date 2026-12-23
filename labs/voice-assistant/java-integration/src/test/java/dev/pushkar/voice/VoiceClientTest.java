package dev.pushkar.voice;

import org.junit.jupiter.api.Test;

import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;

class VoiceClientTest {

    private final ArrayList<VoiceEvent> events = new ArrayList<>();
    private final Messages messages = new Messages(events::add);
    private final Asked socket = new Asked();

    @Test
    void a_text_in_two_parts_is_one_event() {
        messages.onText(socket, "{\"at\": 2840, \"type\": \"hea", false);
        assertThat(events).isEmpty();
        messages.onText(socket, "rd\", \"text\": \"stop\"}", true);
        assertThat(events).extracting(VoiceEvent::type, VoiceEvent::at, VoiceEvent::text)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("heard", 2840, "stop"));
        assertThat(socket.asked).isEqualTo(2);   // without request(1) nothing more would come
    }

    @Test
    void a_say_waits_for_all_of_its_sound() {
        messages.onText(socket, "{\"at\": 3070, \"type\": \"say\", \"text\": \"Okay.\"}", true);
        messages.onBinary(socket, ByteBuffer.wrap(new byte[5000]), false);
        assertThat(events).isEmpty();
        messages.onBinary(socket, ByteBuffer.wrap(new byte[3000]), true);
        assertThat(events).singleElement().satisfies(e -> assertThat(e.sound()).hasSize(8000));
    }

    @Test
    void a_stop_tells_what_was_heard() {
        messages.onText(socket, "{\"at\": 4050, \"type\": \"stop\", \"heard\": \"The next bus\"}", true);
        assertThat(events).singleElement().extracting(VoiceEvent::text).isEqualTo("The next bus");
    }

    @Test
    void a_word_is_a_beep_of_250_ms_and_words_have_gaps() {
        assertThat(Beeps.say("stop")).hasSize(250 * 32);
        assertThat(Beeps.say("on saturday")).hasSize(550 * 32);
    }

    /** A socket that only counts how often it was asked for the next message. */
    static final class Asked implements WebSocket {
        int asked;

        @Override public void request(long n) { asked++; }
        @Override public CompletableFuture<WebSocket> sendText(CharSequence data, boolean last) { return null; }
        @Override public CompletableFuture<WebSocket> sendBinary(ByteBuffer data, boolean last) { return null; }
        @Override public CompletableFuture<WebSocket> sendPing(ByteBuffer message) { return null; }
        @Override public CompletableFuture<WebSocket> sendPong(ByteBuffer message) { return null; }
        @Override public CompletableFuture<WebSocket> sendClose(int code, String reason) { return null; }
        @Override public String getSubprotocol() { return ""; }
        @Override public boolean isOutputClosed() { return false; }
        @Override public boolean isInputClosed() { return false; }
        @Override public void abort() { }
    }
}
