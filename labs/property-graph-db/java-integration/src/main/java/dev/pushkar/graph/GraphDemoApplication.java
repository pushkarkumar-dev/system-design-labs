package dev.pushkar.graph;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;
import java.util.Map;

/**
 * Five people who know each other, and three cities with roads.
 *
 * Start the Rust server first, in labs/property-graph-db:
 *   cargo run --release
 *
 * Then run this, in labs/property-graph-db/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class GraphDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(GraphDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(GraphClient graph) {
        return args -> {
            var people = List.of("Alice", "Bob", "Carol", "Dave", "Eve").stream()
                    .map(name -> graph.addNode("Person", Map.of("name", name))).toList();
            int[][] friends = {{0, 1}, {0, 2}, {1, 2}, {2, 3}, {3, 4}};
            for (int[] pair : friends) {
                graph.addEdge(people.get(pair[0]), people.get(pair[1]), "KNOWS", Map.of());
            }

            String friendsOfFriends = "MATCH (a:Person {name: $name})-[:KNOWS*1..3]->(b:Person) RETURN b.name";
            show(graph, friendsOfFriends);
            graph.createIndex("Person", "name");
            System.out.println("the same with an index on the name:");
            show(graph, friendsOfFriends);

            int oslo = graph.addNode("City", Map.of("name", "Oslo"));
            int bergen = graph.addNode("City", Map.of("name", "Bergen"));
            int hamar = graph.addNode("City", Map.of("name", "Hamar"));
            graph.addEdge(oslo, bergen, "ROAD", Map.of("hours", 10));
            graph.addEdge(oslo, hamar, "ROAD", Map.of("hours", 1));
            graph.addEdge(hamar, bergen, "ROAD", Map.of("hours", 1.5));
            var way = graph.cheapest(oslo, bergen, "ROAD", "hours").orElseThrow();
            System.out.printf("Oslo to Bergen: %.1f hours over %d roads%n", way.cost(), way.edges().size());
        };
    }

    private static void show(GraphClient graph, String query) {
        var result = graph.query(query, Map.of("name", "Alice"));
        System.out.printf("%s%n  %s, looked at %d nodes and %d edges%n", query,
                result.rows().stream().map(row -> row.get(0)).toList(),
                result.looked().nodes(), result.looked().edges());
    }
}
