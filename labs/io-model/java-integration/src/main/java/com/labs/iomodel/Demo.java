package com.labs.iomodel;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Four clients connect and say nothing. Then a fifth one asks. With a port as argument, the lab's C server is asked too. */
public final class Demo {
    private static String fifth(int port) throws IOException {
        List<Client> silent = new ArrayList<>();
        try {
            for (int i = 0; i < 4; i++) silent.add(new Client(port, 1000));
            try (Client asker = new Client(port, 1000)) {
                byte[] answer = asker.send("hi\r\n\r\n").answer();
                return answer == null ? "no answer after 1000 ms" : new String(answer).trim();
            }
        } finally {
            for (Client c : silent) c.close();
        }
    }

    public static void main(String[] args) throws IOException {
        try (PoolServer pool = new PoolServer(0, 4)) {
            System.out.println("a pool of 4 threads, 4 silent clients: " + fifth(pool.port()));
        }
        try (SelectorServer one = new SelectorServer(0)) {
            System.out.println("one thread with a Selector, 4 silent clients: " + fifth(one.port()));
        }
        if (args.length > 0) {
            System.out.println("the C server on port " + args[0] + ", 4 silent clients: " + fifth(Integer.parseInt(args[0])));
        }
    }
}
