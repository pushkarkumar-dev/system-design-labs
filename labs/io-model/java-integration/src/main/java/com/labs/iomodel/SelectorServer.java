package com.labs.iomodel;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.channels.SelectionKey;
import java.nio.channels.Selector;
import java.nio.channels.ServerSocketChannel;
import java.nio.channels.SocketChannel;

/** v2 of the lab: one thread and a Selector, which hands back only the doors that have something.
    A Selector tells again while bytes still lie there, so reading once per turn loses nothing here. */
public final class SelectorServer implements AutoCloseable {
    private final Selector selector = Selector.open();
    private final ServerSocketChannel front = ServerSocketChannel.open();
    private final ByteBuffer part = ByteBuffer.allocate(4096);
    private final Thread loop = new Thread(this::turn, "one-worker");
    private volatile boolean running = true;

    public SelectorServer(int port) throws IOException {
        front.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 512);
        front.configureBlocking(false);
        front.register(selector, SelectionKey.OP_ACCEPT);
        loop.setDaemon(true);
        loop.start();
    }

    public int port() {
        return front.socket().getLocalPort();
    }

    private void turn() {
        while (running) {
            try {
                selector.select(this::serve);          // sleeps until a door has something
            } catch (IOException broken) {
                return;
            }
        }
    }

    private void serve(SelectionKey key) {
        try {
            if (key.isAcceptable()) letIn();
            else if (key.isReadable()) read(key);
            else if (key.isWritable()) write(key);
        } catch (IOException gone) {
            key.cancel();
            closeQuietly(key);
        }
    }

    private void letIn() throws IOException {
        SocketChannel door;
        while ((door = front.accept()) != null) {
            door.configureBlocking(false);
            door.register(selector, SelectionKey.OP_READ, new Talk());
        }
    }

    private void read(SelectionKey key) throws IOException {
        SocketChannel door = (SocketChannel) key.channel();
        part.clear();
        int n = door.read(part);
        if (n < 0) {
            door.close();
            return;
        }
        Talk talk = (Talk) key.attachment();
        if (talk.hear(part.array(), n)) {
            key.attach(ByteBuffer.wrap(talk.answer()));
            key.interestOps(SelectionKey.OP_WRITE);
            write(key);
        }
    }

    /** sends as much as the door takes now. The rest waits for the next turn */
    private void write(SelectionKey key) throws IOException {
        SocketChannel door = (SocketChannel) key.channel();
        ByteBuffer rest = (ByteBuffer) key.attachment();
        door.write(rest);
        if (!rest.hasRemaining()) door.close();
    }

    private static void closeQuietly(SelectionKey key) {
        try {
            key.channel().close();
        } catch (IOException ignored) {
            // nothing left to do
        }
    }

    @Override
    public void close() throws IOException {
        running = false;
        selector.wakeup();
        try {
            loop.join();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        selector.keys().forEach(SelectorServer::closeQuietly);
        selector.close();
        front.close();
    }
}
