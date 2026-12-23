package com.labs.sdfinetuner;

import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Client for the lab's server (src/server.py).
 *
 * <p>Training takes longer than a request should. So the server answers at once
 * with the id of a job, and the client asks from time to time how far it is.
 */
public class FinetunerClient {

    private final RestClient http;

    public FinetunerClient(RestClient http) {
        this.http = http;
    }

    /** Hands in the pictures of your dog. Returns the id of the job. */
    public String train(List<double[]> pictures) {
        return http.post().uri("/train")
                .body(Map.of("pictures", pictures))
                .retrieve().body(Job.class).jobId();
    }

    public Job status(String jobId) {
        return http.get().uri("/status/{id}", jobId).retrieve().body(Job.class);
    }

    /** Asks until the job is over. A job that never ends must not keep this thread for ever. */
    public Job waitFor(String jobId, Duration atMost) throws InterruptedException {
        long end = System.nanoTime() + atMost.toNanos();
        while (true) {
            var job = status(jobId);
            if (job.status().equals("failed")) throw new IllegalStateException(job.error());
            if (job.status().equals("done")) return job;
            if (System.nanoTime() > end) throw new IllegalStateException(jobId + " is still " + job.status());
            Thread.sleep(200);
        }
    }

    /** Asks for pictures. {@code adapter} is the id of a job, or null for the model as it was. */
    public List<double[]> draw(String adapter, String caption, int count) {
        return http.post().uri("/draw")
                .body(new DrawRequest(adapter, caption, count))
                .retrieve().body(Drawn.class).pictures();
    }

    public List<Adapter> adapters() {
        return http.get().uri("/adapters").retrieve().body(new ParameterizedTypeReference<>() {});
    }

    // Python writes job_id, Java writes jobId. Without this line a text would be null, and a missing number an error.
    @JsonNaming(SnakeCaseStrategy.class)
    public record Job(String jobId, String status, int step, int steps, Double loss,
                      int trainedNumbers, int allNumbers, String error) {}

    @JsonNaming(SnakeCaseStrategy.class)
    public record Adapter(String jobId, long sizeBytes) {}

    record DrawRequest(String adapter, String caption, int count) {}

    record Drawn(List<double[]> pictures) {}
}
