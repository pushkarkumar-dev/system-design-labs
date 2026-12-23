package dev.pushkar.tcp;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;

/** A server on a free port of this computer. It takes one connection and does what it is told with it. */
public final class DemoServer implements AutoCloseable {

    @FunctionalInterface
    public interface Talk {
        void with(Socket client) throws IOException, InterruptedException;
    }

    private final ServerSocket server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
    private final Thread thread;

    public DemoServer(Talk talk) throws IOException {
        thread = new Thread(() -> {
            try (Socket client = server.accept()) {
                talk.with(client);
            } catch (IOException | InterruptedException stopped) {
                Thread.currentThread().interrupt();
            }
        });
        thread.setDaemon(true);
        thread.start();
    }

    public InetSocketAddress address() {
        return new InetSocketAddress(server.getInetAddress(), server.getLocalPort());
    }

    @Override
    public void close() throws IOException, InterruptedException {
        server.close();
        thread.interrupt();
        thread.join(2_000);
    }
}
