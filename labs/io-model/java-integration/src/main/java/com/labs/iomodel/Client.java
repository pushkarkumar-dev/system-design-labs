package com.labs.iomodel;

import java.io.IOException;
import java.net.InetAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;

/** A client of the lab's protocol. It gives up after a limit, so a server that never answers shows as such. */
public final class Client implements AutoCloseable {
    private final Socket door;

    public Client(int port, int patienceMillis) throws IOException {
        door = new Socket(InetAddress.getLoopbackAddress(), port);
        door.setSoTimeout(patienceMillis);
    }

    public Client send(String text) throws IOException {
        door.getOutputStream().write(text.getBytes(StandardCharsets.US_ASCII));
        return this;
    }

    /** everything up to the hang up, or null when nothing more came in time */
    public byte[] answer() throws IOException {
        try {
            return door.getInputStream().readAllBytes();
        } catch (SocketTimeoutException tooLong) {
            return null;
        }
    }

    @Override
    public void close() throws IOException {
        door.close();
    }
}
