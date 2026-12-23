package dev.pushkar.pubsub;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** Gives the answers of the Go server, copied from a real run, one after the other. */
class FakeBroker implements AutoCloseable {

    record Answer(int status, String json) {}

    static final int BREAK = 0;
    static final String NOTHING = "{\"messages\":[]}";

    final List<String> requests = new CopyOnWriteArrayList<>();
    private final Map<String, Queue<Answer>> answers = new ConcurrentHashMap<>();
    private final HttpServer http;

    FakeBroker() throws IOException {
        http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        http.createContext("/", exchange -> {
            var call = exchange.getRequestMethod() + " " + exchange.getRequestURI();
            requests.add(call + " " + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var next = answers.getOrDefault(call, new ArrayDeque<>());
            var answer = next.size() > 1 ? next.remove() : next.peek(); // the last one stays
            if (answer == null) answer = new Answer(404, "there is no subscription with this name");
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

    void answer(String call, int status, String... jsons) {
        var next = new ArrayDeque<Answer>();
        for (var json : jsons) next.add(new Answer(status, json));
        answers.put(call, next);
    }

    static String message(String id, String body, int number) {
        return """
                {"messages":[{"id":"%s","topic":"orders","body":"%s",\
                "attributes":{"type":"order"},"key":"7","try":%d}]}""".formatted(id, body, number);
    }

    String url() {
        return "http://127.0.0.1:" + http.getAddress().getPort();
    }

    @Override
    public void close() {
        http.stop(0);
    }
}
