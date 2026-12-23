package dev.pushkar.sql;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Creates a table, asks for rows with and without an index, and makes a mistake in a transaction.
 *
 * Start the Rust server first, in labs/mini-sql-db:
 *   cargo run --release
 *
 * Then run this, in labs/mini-sql-db/java-integration:
 *   mvn spring-boot:run
 *
 * The demo creates its tables. Before a second run, start the server again.
 */
@SpringBootApplication
public class SqlDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(SqlDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(SqlClient db) {
        return args -> {
            db.query("CREATE TABLE products (id INT, name TEXT, price INT)");
            db.query("INSERT INTO products VALUES (1, 'Widget', 10), (2, 'Gadget', 25), "
                    + "(3, 'Doohickey', 5), (4, " + SqlClient.text("Bob's lamp") + ", 50), (5, 'Gizmo', 15)");
            show(db, "SELECT name FROM products WHERE price > 20 ORDER BY price DESC");

            show(db, "SELECT name FROM products WHERE id = 4");
            db.query("CREATE INDEX ON products (id)");
            System.out.println("the same with an index on id:");
            show(db, "SELECT name FROM products WHERE id = 4");

            db.query("CREATE TABLE stock (product INT, pieces INT)");
            try {
                db.query("BEGIN; INSERT INTO products VALUES (6, 'Sprocket', 7); "
                        + "INSERT INTO stock VALUES (6, 'many'); COMMIT");
            } catch (SqlClient.SqlException e) {
                System.out.println("the second INSERT failed: " + e.getMessage());
            }
            show(db, "SELECT name FROM products WHERE id = 6");
        };
    }

    private static void show(SqlClient db, String sql) {
        var result = db.query(sql);
        System.out.printf("%s%n  %s, %d rows read%n", sql, result.column("name"), result.read());
    }
}
