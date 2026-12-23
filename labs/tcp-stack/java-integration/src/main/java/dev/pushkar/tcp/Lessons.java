package dev.pushkar.tcp;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Three things that a program sees, however well TCP does its work. */
public final class Lessons {

    private final Duration readTimeout;

    public Lessons(Duration readTimeout) {
        this.readTimeout = readTimeout;
    }

    /** Three writes, one read: the bytes come in order, and the borders are gone. */
    public String noBorders() throws IOException, InterruptedException {
        var sent = new CountDownLatch(1);
        var got = new AtomicReference<String>();
        try (var server = new DemoServer(client -> {
                 sent.await();
                 Thread.sleep(200);                                  // let all of it arrive
                 byte[] all = new byte[1024];
                 int n = client.getInputStream().read(all);
                 client.getOutputStream().write(all, 0, n);
             });
             var tcp = new TcpClient(server.address(), readTimeout)) {
            tcp.send("cut");
            tcp.send("the");
            tcp.send("wire");
            sent.countDown();
            got.set(tcp.readOnce());
        }
        return got.get();
    }

    /** The same three, each with a new line behind it: now the reader knows where one ends. */
    public List<String> withBorders() throws IOException, InterruptedException {
        var words = new ArrayList<String>();
        try (var server = new DemoServer(client -> client.getOutputStream().write("cut\nthe\nwire\n".getBytes(UTF_8)));
             var tcp = new TcpClient(server.address(), readTimeout)) {
            for (String line = tcp.readLine(); line != null; line = tcp.readLine()) {
                words.add(line);
            }
        }
        return words;
    }

    /** No answer in time. The server has the message all the same: a timeout does not say what happened. */
    public String slowAnswer() throws IOException, InterruptedException {
        var arrived = new AtomicReference<>("nothing");
        var read = new CountDownLatch(1);
        try (var server = new DemoServer(client -> {
                 byte[] all = new byte[1024];
                 int n = client.getInputStream().read(all);
                 arrived.set(new String(all, 0, n, UTF_8));
                 read.countDown();
                 Thread.sleep(60_000);
             });
             var tcp = new TcpClient(server.address(), readTimeout)) {
            tcp.send("pay 40");
            try {
                return "answer: " + tcp.readOnce();
            } catch (SocketTimeoutException tooLate) {
                read.await();
                return "no answer, but the server got \"" + arrived.get() + "\"";
            }
        }
    }
}
