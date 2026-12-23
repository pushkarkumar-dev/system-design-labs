package dev.pushkar.lora;

import com.fasterxml.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;

/**
 * Client for the lab's server (src/server.py).
 *
 * <p>The customer is a part of every request. The server answers many customers
 * in one pass, so there is nothing to switch and nobody to wait for.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, for example 404 for a customer who was never trained.
 */
public class LoraInferenceClient {

    private final RestClient http;

    public LoraInferenceClient(RestClient http) {
        this.http = http;
    }

    /** Trains the strips of one customer. The big model does not change. */
    public Trained train(String customer, List<Sample> samples) {
        return http.post().uri("/train")
                .body(new TrainRequest(customer, samples))
                .retrieve().body(Trained.class);
    }

    public String generate(String customer, String prompt) {
        return http.post().uri("/generate")
                .body(new GenerateRequest(customer, prompt))
                .retrieve().body(Generated.class).text();
    }

    public Stats stats() {
        return http.get().uri("/stats").retrieve().body(Stats.class);
    }

    public record Sample(String prompt, String answer) {}

    record TrainRequest(String customer, List<Sample> samples) {}

    record GenerateRequest(String customer, String prompt) {}

    record Generated(String customer, String text) {}

    // Python writes first_loss, Java writes firstLoss. Without this line every number here is 0.
    @JsonNaming(SnakeCaseStrategy.class)
    public record Trained(String customer, double firstLoss, double lastLoss, long trainedNumbers, long frozenNumbers) {}

    @JsonNaming(SnakeCaseStrategy.class)
    public record Stats(String baseModel, List<String> customers, int passes, int words, int mostTogether) {}
}
