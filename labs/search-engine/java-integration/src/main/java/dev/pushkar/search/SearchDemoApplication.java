package dev.pushkar.search;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.List;

/**
 * Stores a few articles and searches them.
 *
 * Start the Rust server first, in labs/search-engine:
 *   cargo run --release -- --path demo.index
 *
 * Then run this, in labs/search-engine/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class SearchDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(SearchDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(SearchRepository articles) {
        return args -> {
            articles.saveAll(List.of(
                    new Article(1, "Database indexes", "An index finds a row without reading the whole table."),
                    new Article(2, "The write-ahead log", "Every change goes to the log first, then to the database."),
                    new Article(3, "Cheap database", "database database database database database database index"),
                    new Article(4, "An index of words", "For every word the index has a list of documents.")));

            show(articles, "database index");
            show(articles, "ahead log");

            articles.delete(3);
            System.out.println("after deleting article 3:");
            show(articles, "database index");
        };
    }

    private static void show(SearchRepository articles, String query) {
        System.out.println(query);
        articles.search(query).forEach(found ->
                System.out.printf("  %.2f  %s%n", found.score(), found.article().title()));
    }
}
