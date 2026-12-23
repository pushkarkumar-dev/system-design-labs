package dev.pushkar.sql;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the application against a small server that gives the answers of the
 * Rust server, copied from a real run. It finds what a mocked client cannot:
 * a bean that is missing, and a field with another name in the JSON.
 */
class SqlApplicationTest {

    private HttpServer server;
    private ApplicationContextRunner app;
    private volatile byte[] request;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(SqlAutoConfiguration.class))
                .withPropertyValues("mini-sql.base-url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void answer(String path, int status, String type, String body) {
        server.createContext(path, exchange -> {
            request = exchange.getRequestBody().readAllBytes();
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(status, bytes.length);
            try (var out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        });
    }

    @Test
    void rows_keep_their_types_and_the_order_of_the_columns() {
        answer("/query", 200, "application/json", """
                {"columns":["id","name","id"],"rows":[[1,"it's",true],[2,null,false]],"message":"2 rows",
                "steps":[{"name":"Limit","rows":2},{"name":"Scan t","rows":2}],"read":2}""");
        answer("/health", 200, "application/json", "{\"status\":\"ok\",\"tables\":1}");

        app.run(context -> {
            var db = context.getBean(SqlClient.class);
            assertThat(db.isHealthy()).isTrue();
            var result = db.query("SELECT * FROM t");
            assertThat(new String(request, StandardCharsets.UTF_8)).isEqualTo("SELECT * FROM t");
            assertThat(result.rows()).element(0).isEqualTo(List.of(1, "it's", true));
            assertThat(result.column("name")).containsExactly("it's", null);
            assertThat(result.steps()).element(1).isEqualTo(new SqlClient.Step("Scan t", 2));
            assertThat(result.read()).isEqualTo(2);
            assertThatThrownBy(() -> result.column("price")).hasMessageContaining("no column price");
        });
    }

    @Test
    void the_reason_of_the_server_is_in_the_exception() {
        answer("/query", 400, "text/plain; charset=utf-8", "there is no table nowhere");

        app.run(context -> assertThatThrownBy(() -> context.getBean(SqlClient.class).query("SELECT * FROM nowhere"))
                .isInstanceOf(SqlClient.SqlException.class)
                .hasMessage("there is no table nowhere"));
    }

    @Test
    void the_text_arrives_as_utf_8() {
        answer("/query", 200, "application/json",
                "{\"columns\":[],\"rows\":[],\"message\":\"1 rows inserted\",\"steps\":[],\"read\":0}");

        app.run(context -> {
            context.getBean(SqlClient.class).query("INSERT INTO t VALUES ('Zoë')");
            assertThat(request).isEqualTo("INSERT INTO t VALUES ('Zoë')".getBytes(StandardCharsets.UTF_8));
        });
    }

    @Test
    void a_text_stays_one_value_whatever_is_in_it() {
        assertThat(SqlClient.text("x'); INSERT INTO t VALUES ('y")).isEqualTo("'x''); INSERT INTO t VALUES (''y'");
        assertThat(SqlClient.text(null)).isEqualTo("NULL");
    }

    @Test
    void without_a_server_it_is_not_healthy() {
        server.stop(0);
        app.run(context -> assertThat(context.getBean(SqlClient.class).isHealthy()).isFalse());
    }
}
