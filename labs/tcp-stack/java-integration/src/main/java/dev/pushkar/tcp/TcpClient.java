package dev.pushkar.tcp;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.time.Duration;

import static java.nio.charset.StandardCharsets.UTF_8;

/** One connection. TCP carries a stream of bytes: where a message ends, the two programs have to say. */
public final class TcpClient implements AutoCloseable {

    private final Socket socket = new Socket();

    public TcpClient(InetSocketAddress server, Duration readTimeout) throws IOException {
        socket.connect(server, 2_000);                        // the three-way handshake
        socket.setSoTimeout((int) readTimeout.toMillis());    // without this, a read may wait for ever
    }

    public void send(String text) throws IOException {
        socket.getOutputStream().write(text.getBytes(UTF_8));
    }

    /** One read: whatever has arrived, which may be half a message or three of them. */
    public String readOnce() throws IOException {
        byte[] buffer = new byte[1024];
        int n = socket.getInputStream().read(buffer);
        return n < 0 ? null : new String(buffer, 0, n, UTF_8);
    }

    /** One message of ours: everything up to the next new line. Null: the other side has closed. */
    public String readLine() throws IOException {
        var line = new ByteArrayOutputStream();
        for (int b = socket.getInputStream().read(); b != '\n'; b = socket.getInputStream().read()) {
            if (b < 0) {
                return null;
            }
            line.write(b);
        }
        return line.toString(UTF_8);
    }

    @Override
    public void close() throws IOException {
        socket.close();
    }
}
