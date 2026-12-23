package dev.pushkar.rpc;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The client against a small server that speaks the frames of the Go server. */
@Timeout(30)
class RpcClientTest {

    private static final Duration WAIT = Duration.ofSeconds(20);

    private ServerSocket door;
    private RpcClient client;
    private Socket server;

    @BeforeEach
    void connect() throws IOException {
        door = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
        client = new RpcClient("127.0.0.1", door.getLocalPort());
        server = door.accept();
    }

    @AfterEach
    void stop() throws IOException {
        client.close();
        server.close();
        door.close();
    }

    record Frame(int number, String body) {}

    private Frame read() throws IOException {
        var in = new DataInputStream(server.getInputStream());
        int length = in.readInt();
        int number = in.readInt();
        return new Frame(number, new String(in.readNBytes(length), StandardCharsets.UTF_8));
    }

    private static byte[] frame(int number, String body) {
        var bytes = body.getBytes(StandardCharsets.UTF_8);
        return ByteBuffer.allocate(8 + bytes.length).putInt(bytes.length).putInt(number).put(bytes).array();
    }

    private static <T> CompletableFuture<T> later(Callable<T> call) {
        var result = new CompletableFuture<T>();
        new Thread(() -> {
            try {
                result.complete(call.call());
            } catch (Exception e) {
                result.completeExceptionally(e);
            }
        }).start();
        return result;
    }

    @Test
    void sends_the_bytes_that_the_go_server_expects() throws Exception {
        var tea = later(() -> client.call("Stock.Count", "tea", Integer.class, WAIT));
        assertThat(read()).isEqualTo(new Frame(1, "{\"method\":\"Stock.Count\",\"args\":\"tea\",\"timeout_ms\":20000}"));
        server.getOutputStream().write(frame(1, "{\"result\":3}"));
        assertThat(tea.get()).isEqualTo(3);
    }

    @Test
    void every_reply_finds_its_call_in_any_order_and_in_lumps_of_one_byte() throws Exception {
        var slow = later(() -> client.call("Stock.CountAll", null, Integer.class, WAIT));
        var first = read();
        var quick = later(() -> client.call("Stock.Count", "milk", Integer.class, WAIT));
        var second = read();

        OutputStream out = server.getOutputStream();
        for (byte b : frame(second.number(), "{\"result\":5}")) {
            out.write(b);
            out.flush();
        }
        assertThat(quick.get()).isEqualTo(5);
        assertThat(slow.isDone()).isFalse();
        out.write(frame(first.number(), "{\"result\":20}"));
        assertThat(slow.get()).isEqualTo(20);
    }

    @Test
    void a_late_reply_is_thrown_away() throws Exception {
        assertThatThrownBy(() -> client.call("Stock.CountAll", null, Integer.class, Duration.ofMillis(20)))
                .isInstanceOf(TimeoutException.class);
        var late = read();
        var milk = later(() -> client.call("Stock.Count", "milk", Integer.class, WAIT));
        var next = read();
        server.getOutputStream().write(frame(late.number(), "{\"result\":20}"));
        server.getOutputStream().write(frame(next.number(), "{\"result\":5}"));
        assertThat(milk.get()).isEqualTo(5);
    }

    @Test
    void an_error_from_the_other_side_is_an_exception() throws Exception {
        var shelf = later(() -> client.call("Stock.OnShelf", 7, String.class, WAIT));
        server.getOutputStream().write(frame(read().number(), "{\"error\":\"panic: runtime error: index out of range [7] with length 3\"}"));
        assertThatThrownBy(shelf::get).hasCauseInstanceOf(RpcClient.RpcException.class).hasMessageContaining("out of range");
    }

    @Test
    void nobody_waits_for_ever_when_the_server_is_gone() throws Exception {
        var one = later(() -> client.call("Stock.Count", "tea", Integer.class, WAIT));
        var two = later(() -> client.call("Stock.Count", "milk", Integer.class, WAIT));
        read();
        read();
        server.close();
        assertThatThrownBy(one::get).hasCauseInstanceOf(IOException.class);
        assertThatThrownBy(two::get).hasCauseInstanceOf(IOException.class);
        assertThatThrownBy(() -> client.call("Stock.Count", "rice", Integer.class, WAIT)).isInstanceOf(IOException.class);
    }

    @Test
    void spring_boot_finds_the_client_and_the_stock_room() {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(RpcAutoConfiguration.class))
                .withPropertyValues("rpc.port=" + door.getLocalPort(), "rpc.timeout=20s")
                .run(context -> {
                    server.close();
                    server = door.accept();
                    var rice = later(() -> context.getBean(StockRoom.class).count("rice"));
                    var asked = read();
                    assertThat(asked.body()).contains("Stock.Count", "rice", "20000");
                    server.getOutputStream().write(frame(asked.number(), "{\"result\":12}"));
                    assertThat(rice.get()).isEqualTo(12);
                });
    }
}
