package dev.pushkar.tcp;

import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.Test;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class LessonsTest {

    private final Lessons lessons = new Lessons(Duration.ofMillis(500));

    @Test
    void threeWritesAreOneStreamOfBytes() throws Exception {
        assertEquals("cutthewire", lessons.noBorders());
    }

    @Test
    void aNewLineGivesTheMessagesBack() throws Exception {
        assertEquals(List.of("cut", "the", "wire"), lessons.withBorders());
    }

    @Test
    void aTimeoutDoesNotSayThatNothingArrived() throws Exception {
        assertEquals("no answer, but the server got \"pay 40\"", lessons.slowAnswer());
    }

    @Test
    void aReadWaitsNoLongerThanItsTimeout() throws Exception {
        try (var server = new DemoServer(client -> Thread.sleep(60_000));
             var tcp = new TcpClient(server.address(), Duration.ofMillis(200))) {
            assertThrows(SocketTimeoutException.class, tcp::readOnce);
        }
    }

    @Test
    void aLineKeepsLettersThatNeedTwoBytes() throws Exception {
        try (var server = new DemoServer(client -> client.getOutputStream().write("café\n".getBytes(UTF_8)));
             var tcp = new TcpClient(server.address(), Duration.ofSeconds(2))) {
            assertEquals("café", tcp.readLine());
        }
    }

    @Test
    void aClosedConnectionReadsAsNull() throws Exception {
        try (var server = new DemoServer(client -> { });
             var tcp = new TcpClient(server.address(), Duration.ofSeconds(2))) {
            assertNull(tcp.readOnce());
        }
    }
}
