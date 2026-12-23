package dev.pushkar.ratelimit;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;

/** Thin HTTP client for the Go rate limiter. */
public class RateLimiterClient {

    private final RestClient http;

    public RateLimiterClient(String serviceUrl, Duration timeout) {
        // Without a timeout, a limiter that hangs makes every request hang.
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(timeout);
        requests.setReadTimeout(timeout);
        this.http = RestClient.builder().baseUrl(serviceUrl).requestFactory(requests).build();
    }

    /**
     * Asks about one request. The server counts it when the answer is yes.
     *
     * @throws RestClientException when there is no answer
     */
    public Answer check(String key, String tier) {
        return http.get()
                .uri("/check?key={key}&tier={tier}", key, tier)
                .retrieve()
                // 429 is an answer and not a failure. Without this line it is
                // an exception, like a server that is gone.
                .onStatus(status -> status.value() == 429, (request, response) -> {})
                .body(Answer.class);
    }

    /** The server writes {@code retry_after}, in seconds. Without the annotation Jackson misses the number and stops. */
    public record Answer(boolean allowed, int remaining, @JsonProperty("retry_after") int retryAfter) {}
}
