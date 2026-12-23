package dev.pushkar.graph;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class GraphApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private final Map<String, String> requests = new ConcurrentHashMap<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(GraphAutoConfiguration.class))
                .withPropertyValues("graph.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String type, String text) {
        server.createContext(path, exchange -> {
            requests.put(path, exchange.getRequestURI() + " "
                    + new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = text.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    private void answer(String path, String json) {
        answer(path, 200, "application/json", json);
    }

    @Test
    void nodes_edges_and_indexes_are_sent_with_the_names_of_the_server() {
        answer("/nodes", "{\"id\":4}");
        answer("/edges", "{\"id\":7}");
        answer("/indexes", "{\"ok\":true}");

        app.run(context -> {
            var graph = context.getBean(GraphClient.class);
            assertThat(graph.addNode("Person", Map.of("name", "Zoë"))).isEqualTo(4);
            assertThat(requests.get("/nodes")).contains("\"labels\":[\"Person\"]", "\"properties\":{\"name\":\"Zoë\"}");
            assertThat(graph.addEdge(4, 2, "KNOWS", Map.of())).isEqualTo(7);
            assertThat(requests.get("/edges")).contains("\"from\":4", "\"to\":2", "\"type\":\"KNOWS\"");
            graph.createIndex("Person", "name");
            assertThat(requests.get("/indexes")).contains("\"label\":\"Person\"", "\"property\":\"name\"");
        });
    }

    @Test
    void rows_can_have_values_nodes_and_nothing() {
        answer("/query", """
                {"columns":["b.name","b.size","b"],"rows":[["Rome",null,{"id":2,"labels":["City"],
                "properties":{"name":"Rome"}}]],"looked":{"nodes":1,"edges":2}}""");

        app.run(context -> {
            var result = context.getBean(GraphClient.class)
                    .query("MATCH (a {name: $name})-->(b) RETURN b.name, b.size, b", Map.of("name", "Oslo"));
            assertThat(requests.get("/query")).contains("\"parameters\":{\"name\":\"Oslo\"}");
            assertThat(result.rows().get(0).get(0)).isEqualTo("Rome");
            assertThat(result.rows().get(0).get(1)).isNull();
            assertThat(result.rows().get(0).get(2))
                    .isEqualTo(Map.of("id", 2, "labels", List.of("City"), "properties", Map.of("name", "Rome")));
            assertThat(result.looked()).isEqualTo(new GraphClient.Looked(1, 2));
        });
    }

    @Test
    void a_way_or_no_way() {
        answer("/cheapest", "{\"way\":{\"cost\":2.0,\"nodes\":[0,1,2],\"edges\":[1,2]},\"looked\":{\"nodes\":2,\"edges\":3}}");

        app.run(context -> {
            var way = context.getBean(GraphClient.class).cheapest(0, 2, "ROAD", "km");
            assertThat(way).contains(new GraphClient.Way(2.0, List.of(0, 1, 2), List.of(1, 2)));
            assertThat(requests.get("/cheapest")).startsWith("/cheapest?from=0&to=2&type=ROAD&cost=km");
        });

        server.removeContext("/cheapest");
        answer("/cheapest", "{\"way\":null,\"looked\":{\"nodes\":1,\"edges\":0}}");
        app.run(context -> assertThat(context.getBean(GraphClient.class).cheapest(2, 0, "ROAD", "km")).isEmpty());
    }

    @Test
    void the_reason_of_the_server_is_in_the_exception() {
        answer("/query", 400, "text/plain; charset=utf-8", "expected ) but got RETURN");

        app.run(context -> assertThatThrownBy(() ->
                context.getBean(GraphClient.class).query("MATCH (a RETURN a", Map.of()))
                .isInstanceOf(GraphClient.GraphException.class)
                .hasMessage("expected ) but got RETURN"));
    }
}
