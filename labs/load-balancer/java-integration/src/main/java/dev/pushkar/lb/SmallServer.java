package dev.pushkar.lb;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;

/** A server for the demo. It says its name, and it can be stopped and started. */
class SmallServer {

    private final String name;
    private final int port;
    private HttpServer http;

    SmallServer(String name, int port) {
        this.name = name;
        this.port = port;
        start();
    }

    void start() {
        try {
            http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        http.createContext("/", exchange -> {
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("X-Server", name);
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        http.start();
    }

    void stop() {
        http.stop(0);
    }
}
