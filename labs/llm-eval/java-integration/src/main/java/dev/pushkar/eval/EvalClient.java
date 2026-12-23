package dev.pushkar.eval;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.List;

/** Client for the Python server of this lab. */
public class EvalClient {

    private final RestClient http;

    public EvalClient(String baseUrl) {
        // Java asks for HTTP/2 first. uvicorn does not speak it, and loses the text we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /**
     * Is the new prompt or model better than the old one?
     *
     * @param old  right or not, one entry for each test question
     * @param next the same questions in the same order
     */
    public Verdict compare(List<Boolean> old, List<Boolean> next) {
        return post("/compare", new Results(old, next));
    }

    /** Two toy models, judged by one version: v0, v1, v2 or v3. */
    public Verdict evaluate(String version) {
        return post("/evaluate", new Version(version));
    }

    /** Error bars for one score. */
    public Interval interval(int right, int count) {
        return http.get()
                .uri("/interval?right={right}&count={count}", right, count)
                .retrieve()
                .body(Interval.class);
    }

    public boolean isHealthy() {
        try {
            var health = http.get().uri("/health").retrieve().body(Health.class);
            return health != null && "ok".equals(health.status());
        } catch (RestClientException e) {
            return false;
        }
    }

    private Verdict post(String path, Object body) {
        return http.post().uri(path)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(Verdict.class);
    }

    record Results(List<Boolean> a, List<Boolean> b) {}

    record Version(String version) {}

    record Health(String status) {}

    public record Interval(double low, double high) {}

    /** v0 and v1 know no error bars, so low and high can be null. */
    public record Score(int right, int questions, double share, Double low, Double high) {}

    /** a is the old one, b the new one. The server writes gap_low, Java wants gapLow. */
    public record Verdict(String verdict, Score a, Score b, double gap,
                          @JsonProperty("gap_low") Double gapLow,
                          @JsonProperty("gap_high") Double gapHigh) {}
}
