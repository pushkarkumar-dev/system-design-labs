package dev.pushkar.sql;

import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

/**
 * Sends SQL to the Rust server and reads the answer.
 *
 * <p>The server has no {@code ?} for values, as JDBC has. A text from outside has to go
 * through {@link #text}: a quote in it would end the text, and the rest would be read as SQL.
 */
public class SqlClient {

    /** Without the charset Spring sends ISO-8859-1, and the server refuses every umlaut. */
    private static final MediaType SQL = new MediaType(MediaType.TEXT_PLAIN, StandardCharsets.UTF_8);

    private final RestClient http;

    public SqlClient(SqlProperties props) {
        var client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofMillis(props.connectTimeoutMs()))
                .build();
        var requests = new JdkClientHttpRequestFactory(client);
        requests.setReadTimeout(Duration.ofMillis(props.readTimeoutMs()));
        this.http = RestClient.builder().baseUrl(props.baseUrl()).requestFactory(requests).build();
    }

    /**
     * Runs one or more statements, separated by {@code ;}, and returns the last answer.
     * A transaction has to begin and end in the same call: calls of others can get in between.
     */
    public QueryResult query(String sql) {
        return http.post().uri("/query")
                .contentType(SQL)
                .body(sql)
                .retrieve()
                .onStatus(HttpStatusCode::isError, (request, response) -> {
                    var reason = new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8);
                    throw new SqlException(reason);
                })
                .body(QueryResult.class);
    }

    /** Puts a text into quotes so that it is one value, whatever is in it. */
    public static String text(String value) {
        return value == null ? "NULL" : "'" + value.replace("'", "''") + "'";
    }

    public boolean isHealthy() {
        try {
            http.get().uri("/health").retrieve().toBodilessEntity();
            return true;
        } catch (RestClientException e) {
            return false;
        }
    }

    /**
     * @param rows a list per row, in the order of the columns. After a join two columns can
     *             have the same name, so a map would lose one of them.
     * @param steps what the database did, the last step first
     * @param read  how many rows it had to read for that
     */
    public record QueryResult(List<String> columns, List<List<Object>> rows, String message,
                              List<Step> steps, int read) {

        /** All values of one column. */
        public List<Object> column(String name) {
            int place = columns.indexOf(name);
            if (place < 0) throw new IllegalArgumentException("no column " + name + " in " + columns);
            return rows.stream().map(row -> row.get(place)).toList();
        }
    }

    public record Step(String name, int rows) {}

    /** The server refused the statement. The message says why. */
    public static class SqlException extends RuntimeException {
        public SqlException(String message) { super(message); }
    }
}
