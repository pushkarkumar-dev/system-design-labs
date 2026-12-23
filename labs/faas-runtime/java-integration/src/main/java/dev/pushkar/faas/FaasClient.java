package dev.pushkar.faas;

import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

/**
 * Calls a function in this lab's runtime.
 *
 * <p>{@link RestClient} throws an exception on any answer that is not 2xx: 504
 * when the function took too long, 502 when it crashed. No answer in time is an
 * exception too. Nobody knows then how far the function got, so only repeat a
 * call that may happen twice.
 */
public class FaasClient {

    private final RestClient http;

    public FaasClient(RestClient http) {
        this.http = http;
    }

    public String invoke(String function, String input) {
        return http.post()
                .uri("/invoke/{name}", function)
                .contentType(MediaType.TEXT_PLAIN)
                .body(input)
                .retrieve()
                .body(String.class);
    }

    public Stats stats(String function) {
        return http.get()
                .uri("/stats/{name}", function)
                .retrieve()
                .body(Stats.class);
    }

    /**
     * @param cold     new rooms where the caller waited for the start-up code
     * @param restored new rooms that began with a photo
     * @param warm     calls that found a free room
     */
    public record Stats(int calls, int cold, int restored, int warm, int timeouts, int crashes,
                        int open, double gbSeconds, double dollars) {}
}
