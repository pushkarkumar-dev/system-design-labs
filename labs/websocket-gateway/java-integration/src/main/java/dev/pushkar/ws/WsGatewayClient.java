package dev.pushkar.ws;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import tools.jackson.databind.ObjectMapper;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;

/**
 * One phone in one room of the Go gateway (v3).
 *
 * <p>It remembers its token and the last message that it has seen. After a lost
 * line, {@link #comeBack} brings both, and the gateway sends what is missing.
 */
public class WsGatewayClient extends TextWebSocketHandler implements AutoCloseable {

    /** What happens in the room. Fields that an event does not have are null or 0. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Event(String event, Long number, String user, String text, List<String> here, String token) {
        public Event {
            if (number == null) number = 0L;   // Jackson does not read a missing number into a long
        }
    }

    private final WsGatewayProperties gateway;
    private final Consumer<Event> listener;
    private final ObjectMapper json = new ObjectMapper();

    private volatile WebSocketSession line;
    private volatile String token;
    private volatile long seen = -1;

    public WsGatewayClient(WsGatewayProperties gateway, Consumer<Event> listener) {
        this.gateway = gateway;
        this.listener = listener;
    }

    public void join(String room, String user) throws IOException {
        seen = -1;
        connect(Map.of("room", room, "user", user));
    }

    /** The same phone on a new line. */
    public void comeBack() throws IOException {
        connect(Map.of("token", token, "seen", seen));
    }

    public void say(String text) throws IOException {
        line.sendMessage(new TextMessage(text));
    }

    private void connect(Map<String, ?> ask) throws IOException {
        close();
        var url = UriComponentsBuilder.fromUri(gateway.url());
        ask.keySet().forEach(name -> url.queryParam(name, "{" + name + "}"));
        var full = url.encode().buildAndExpand(ask).toUri(); // "a&b" is a fine name for a room
        try {
            new StandardWebSocketClient().execute(this, null, full)
                    .get(gateway.timeout().toMillis(), TimeUnit.MILLISECONDS);
        } catch (ExecutionException | TimeoutException e) {
            throw new IOException("the gateway does not let us in", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("interrupted", e);
        }
    }

    /**
     * A plain session does not allow two threads to send at once. This one has a
     * queue, like the phones in v1: 5 seconds and 64 KB, then it gives up.
     */
    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        line = new ConcurrentWebSocketSessionDecorator(session, 5_000, 64 << 10);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        var event = json.readValue(message.getPayload(), Event.class);
        if (event.token() != null) {
            token = event.token();
            return;
        }
        // A number that jumps means that something is missing. Then `seen` stays
        // where it is, and comeBack() gets the rest.
        boolean next = event.event().equals("message") && event.number() == seen + 1;
        if (seen < 0 || next) seen = event.number();
        listener.accept(event);
    }

    @Override
    public void close() throws IOException {
        if (line != null) line.close();
    }
}
