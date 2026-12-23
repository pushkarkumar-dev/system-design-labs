package dev.pushkar.kafka;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** Answers in the same form as the Go server. Without an answer it says 409. */
class FakeBroker implements AutoCloseable {

    static final String BREAK = "break the connection";

    final List<String> requests = new CopyOnWriteArrayList<>();
    final Map<String, String> answers = new ConcurrentHashMap<>();
    private final HttpServer http;

    FakeBroker() throws IOException {
        http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        http.createContext("/", exchange -> {
            var path = exchange.getRequestURI().toString();
            requests.add(path + " " + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var json = answers.get(path);
            if (BREAK.equals(json)) {
                exchange.close(); // the request was read, and there is no answer
                return;
            }
            var body = (json == null ? "join again" : json).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", json == null ? "text/plain" : "application/json");
            exchange.sendResponseHeaders(json == null ? 409 : 200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        http.start();
    }

    String url() {
        return "http://127.0.0.1:" + http.getAddress().getPort();
    }

    /** One member that reads partition 0 of the topic "orders". */
    void member(String id, long savedPlace) {
        answers.put("/groups/mail/join", "{\"groupId\":\"mail\",\"memberId\":\"" + id + "\"}");
        answers.put("/groups/mail/heartbeat?memberId=" + id, "{\"status\":\"ok\"}");
        answers.put("/groups/mail/assignment?memberId=" + id, "{\"partitions\":[0]}");
        answers.put("/groups/mail/offset?topic=orders&partition=0",
                "{\"group\":\"mail\",\"topic\":\"orders\",\"partition\":0,\"offset\":" + savedPlace + "}");
    }

    void messages(long from, String json) {
        answers.put("/consume?topic=orders&partition=0&offset=" + from + "&limit=10", "{\"messages\":[" + json + "]}");
    }

    @Override
    public void close() {
        http.stop(0);
    }
}
