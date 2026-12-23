package dev.pushkar.rpc;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.Socket;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Calls functions of the Go server (v3) over one connection, from many threads.
 *
 * <p>A frame is length(4), number(4), body. {@code writeInt} and {@code readInt}
 * use the same byte order as Go's {@code binary.BigEndian}.
 *
 * <p>When the connection ends, this client is finished. gRPC's ManagedChannel
 * would connect again.
 */
public class RpcClient implements AutoCloseable {

    private static final int MAX_BODY = 4 << 20;

    private final Socket socket;
    private final DataOutputStream out;
    private final ObjectMapper json = new ObjectMapper();
    private final AtomicInteger last = new AtomicInteger();
    private final Map<Integer, CompletableFuture<JsonNode>> open = new ConcurrentHashMap<>();
    private volatile IOException ended;

    public RpcClient(String host, int port) throws IOException {
        socket = new Socket(host, port);
        socket.setTcpNoDelay(true);
        out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
        var in = new DataInputStream(socket.getInputStream());
        var reader = new Thread(() -> readReplies(in), "rpc-replies");
        reader.setDaemon(true);
        reader.start();
    }

    /** Runs a function on the server. The server hears how long we wait, and stops when we do. */
    public <T> T call(String method, Object args, Class<T> type, Duration timeout) throws IOException, TimeoutException {
        int number = last.incrementAndGet();
        var reply = new CompletableFuture<JsonNode>();
        open.put(number, reply); // first the note, then the call: a reply can be quick
        try {
            if (ended != null) throw ended;
            send(number, json.writeValueAsBytes(new Request(method, args, timeout.toMillis())));
            var answer = reply.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
            if (answer.hasNonNull("error")) throw new RpcException(answer.get("error").asText());
            return json.convertValue(answer.get("result"), type);
        } catch (ExecutionException e) {
            throw new IOException("the connection ended before the reply came", e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("interrupted", e);
        } finally {
            open.remove(number);
        }
    }

    private synchronized void send(int number, byte[] body) throws IOException {
        out.writeInt(body.length);
        out.writeInt(number);
        out.write(body);
        out.flush();
    }

    private void readReplies(DataInputStream in) {
        try {
            while (true) {
                int length = in.readInt();
                int number = in.readInt();
                if (length < 0 || length > MAX_BODY) throw new IOException("a reply of " + length + " bytes");
                var body = new byte[length];
                in.readFully(body); // not read(): that one takes what is there
                var reply = json.readTree(body);
                var waiting = open.remove(number);
                if (waiting != null) waiting.complete(reply);
            }
        } catch (IOException e) {
            ended = e;
            open.values().forEach(call -> call.completeExceptionally(e));
        }
    }

    @Override
    public void close() throws IOException {
        socket.close();
    }

    record Request(String method, Object args, @JsonProperty("timeout_ms") long timeoutMs) {}

    /** The function ran and failed, or the server does not have it. */
    public static class RpcException extends RuntimeException {
        public RpcException(String message) { super(message); }
    }
}
