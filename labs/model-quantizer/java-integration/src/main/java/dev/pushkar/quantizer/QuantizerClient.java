package dev.pushkar.quantizer;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.util.List;

/** Client for the Python server of this lab. */
public class QuantizerClient {

    private final RestClient http;

    public QuantizerClient(String baseUrl) {
        // Java asks for HTTP/2 first. uvicorn does not speak it, and loses the text we send.
        var http1 = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(new JdkClientHttpRequestFactory(http1))
                .build();
    }

    /**
     * Your own weights through one version.
     *
     * @param version v0 (8 bits), v1 (4 bits), v2 (4 bits in groups of 32) or v3 (GGUF blocks)
     */
    public Quantized quantize(List<Double> weights, String version) {
        return http.post()
                .uri("/quantize")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Request(weights, version))
                .retrieve()
                .body(Quantized.class);
    }

    /** The same 4,096 weights through all versions. One of them is {@code outlier} times as large as the others. */
    public List<Measured> compare(double outlier) {
        var rows = http.get()
                .uri("/compare?outlier={outlier}", outlier)
                .retrieve()
                .body(Measured[].class);
        return rows == null ? List.of() : List.of(rows);
    }

    public boolean isHealthy() {
        try {
            var health = http.get().uri("/health").retrieve().body(Health.class);
            return health != null && "ok".equals(health.status());
        } catch (RestClientException e) {
            return false;
        }
    }

    // The server writes bits_per_weight. Without the annotation Jackson misses the number and stops.

    record Request(List<Double> weights, String version) {}

    public record Measured(String version, int bytes,
                           @JsonProperty("bits_per_weight") double bitsPerWeight,
                           @JsonProperty("times_smaller") double timesSmaller,
                           double error, double worst) {}

    public record Quantized(List<Double> restored, int bytes, double error) {}

    record Health(String status) {}
}
