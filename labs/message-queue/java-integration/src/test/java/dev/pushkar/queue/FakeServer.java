package dev.pushkar.queue;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** Answers in the same form as the Go server. Only the ids and the receipts are shorter. */
class FakeServer implements AutoCloseable {

    record Answer(int status, String json) {}

    static final int BREAK = 0;

    final List<String> requests = new CopyOnWriteArrayList<>();
    private final Map<String, Answer> answers = new ConcurrentHashMap<>();
    private final HttpServer http;

    FakeServer() throws IOException {
        http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        http.createContext("/", exchange -> {
            var call = exchange.getRequestMethod() + " " + exchange.getRequestURI();
            requests.add(call + " " + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var answer = answers.getOrDefault(call, new Answer(404, "there is no queue with this name"));
            if (answer.status() == BREAK) {
                exchange.close(); // the request was read, and there is no answer
                return;
            }
            var body = answer.json().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", answer.status() < 400 ? "application/json" : "text/plain");
            exchange.sendResponseHeaders(answer.status(), body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        http.start();
    }

    void answer(String call, int status, String json) {
        answers.put(call, new Answer(status, json));
    }

    /** "orders" has two messages, with the receipts r1 and r2. */
    void twoMessages() {
        answer("GET /queues/orders/messages?max=10&waitSeconds=3", 200, """
                {"messages":[{"id":"1","body":"order 1","group":"","receipt":"r1","receives":1},\
                {"id":"2","body":"order 2","group":"ada","receipt":"r2","receives":3}]}""");
        answer("DELETE /queues/orders/messages/r1", 200, "{\"deleted\":true}");
        answer("DELETE /queues/orders/messages/r2", 410,
                "this receipt is not valid: the message is deleted, or somebody else has it");
    }

    String url() {
        return "http://127.0.0.1:" + http.getAddress().getPort();
    }

    @Override
    public void close() {
        http.stop(0);
    }
}
