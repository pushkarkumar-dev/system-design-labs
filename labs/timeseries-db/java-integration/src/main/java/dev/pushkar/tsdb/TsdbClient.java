package dev.pushkar.tsdb;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.util.List;

/**
 * Talks to the Rust server. All times are milliseconds since 1970.
 *
 * <p>{@link RestClient} throws on any answer that is not 2xx.
 */
public class TsdbClient {

    private final RestClient http;

    public TsdbClient(String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /** Sends all points in one request. A point that is older than the last one of its metric is refused. */
    public Inserted insert(List<NewPoint> points) {
        return http.post().uri("/insert")
                .contentType(MediaType.APPLICATION_JSON)
                .body(points)
                .retrieve()
                .body(Inserted.class);
    }

    /** The points from {@code start} up to and including {@code end}. */
    public List<Point> query(String metric, long start, long end) {
        return http.get()
                .uri("/query?metric={metric}&start={start}&end={end}", metric, start, end)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /** One bar for every {@code step} milliseconds. Whole minutes and hours don't need the points any more. */
    public Chart chart(String metric, long start, long end, long step) {
        return http.get()
                .uri("/chart?metric={metric}&start={start}&end={end}&step={step}", metric, start, end, step)
                .retrieve()
                .body(Chart.class);
    }

    public List<String> metrics() {
        return http.get().uri("/metrics").retrieve().body(new ParameterizedTypeReference<>() {});
    }

    public record NewPoint(String metric, long timestamp, double value) {}

    public record Inserted(int inserted, int late) {}

    public record Point(long timestamp, double value) {}

    /** @param read how many points or summaries the server had to read for the bars */
    public record Chart(List<Bar> bars, int read) {}

    public record Bar(long timestamp, long count, double average, double min, double max) {}
}
