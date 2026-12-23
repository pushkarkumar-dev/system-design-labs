package com.labs.iomodel;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class ServersTest {
    private static final String ASK = "hi\r\n\r\n";

    private static List<Client> silent(int port, int count) throws IOException {
        List<Client> list = new ArrayList<>();
        for (int i = 0; i < count; i++) list.add(new Client(port, 5000));
        return list;
    }

    private static void everyRequestIsAnswered(int port) throws IOException {
        try (Client half = new Client(port, 300)) {
            assertNull(half.send("hi\r\n").answer(), "half a request waits");
        }
        try (Client rest = new Client(port, 5000)) {
            assertEquals("hello\n", new String(rest.send("hi\r\n").send("\r\n").answer()));
        }
        try (Client longOne = new Client(port, 5000)) {
            assertEquals("hello\n", new String(longOne.send("a".repeat(8190) + "\n\n").answer()));
        }
        try (Client big = new Client(port, 5000)) {
            assertEquals(Talk.BIG, big.send("big\r\n\r\n").answer().length);
        }
    }

    @Test
    void aFullPoolAnswersNobodyElse() throws IOException {
        try (PoolServer server = new PoolServer(0, 4)) {
            List<Client> quiet = silent(server.port(), 4);
            try (Client fifth = new Client(server.port(), 500)) {
                assertNull(fifth.send(ASK).answer());
                quiet.get(0).close();                      // one thread is free again
                assertNotNull(fifth.answer());
            }
            for (Client c : quiet) c.close();
        }
    }

    @Test
    void theSelectorDoesNotWaitForTheSilentOnes() throws IOException {
        try (SelectorServer server = new SelectorServer(0)) {
            List<Client> quiet = silent(server.port(), 40);
            try (Client next = new Client(server.port(), 5000)) {
                assertEquals("hello\n", new String(next.send(ASK).answer()));
            }
            for (Client c : quiet) c.close();
        }
    }

    @Test
    void thePoolSpeaksTheProtocol() throws IOException {
        try (PoolServer server = new PoolServer(0, 4)) {
            everyRequestIsAnswered(server.port());
        }
    }

    @Test
    void theSelectorSpeaksTheProtocol() throws IOException {
        try (SelectorServer server = new SelectorServer(0)) {
            everyRequestIsAnswered(server.port());
        }
    }
}
