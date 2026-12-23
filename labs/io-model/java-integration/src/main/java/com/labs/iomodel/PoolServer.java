package com.labs.iomodel;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** v1 of the lab with a limit: blocking calls, and a fixed pool of threads. A silent client keeps one thread. */
public final class PoolServer implements AutoCloseable {
    private final ServerSocket front;
    private final ExecutorService pool;
    private final Set<Socket> open = ConcurrentHashMap.newKeySet();

    public PoolServer(int port, int threads) throws IOException {
        front = new ServerSocket(port, 512, InetAddress.getLoopbackAddress());
        pool = Executors.newFixedThreadPool(threads);
        Thread letIn = new Thread(this::letIn, "front-door");
        letIn.setDaemon(true);
        letIn.start();
    }

    public int port() {
        return front.getLocalPort();
    }

    private void letIn() {
        while (!front.isClosed()) {
            try {
                Socket door = front.accept();
                open.add(door);
                pool.execute(() -> serve(door));
            } catch (IOException closed) {
                return;
            }
        }
    }

    private void serve(Socket door) {
        try (door) {
            Talk talk = new Talk();
            byte[] part = new byte[4096];
            int n;
            while ((n = door.getInputStream().read(part)) > 0) {      // this thread waits here
                if (talk.hear(part, n)) {
                    door.getOutputStream().write(talk.answer());
                    return;
                }
            }
        } catch (IOException gone) {
            // the client left, or the server is closing
        } finally {
            open.remove(door);
        }
    }

    @Override
    public void close() throws IOException {
        front.close();
        pool.shutdownNow();
        for (Socket door : open) door.close();
    }
}
