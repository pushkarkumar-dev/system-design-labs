package dev.pushkar.stream;

import com.fasterxml.jackson.annotation.JsonFormat;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** Sends events to the Go server, and gets the sums of the windows that have ended. */
public class StreamProcessorClient {

    private final RestClient http;

    public StreamProcessorClient(String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /**
     * Makes a stream, or starts it again with nothing in it.
     *
     * @param size length of a window
     * @param step from one window to the next. As long as the window: no overlap
     * @param lag  how long to wait for slow events
     */
    public void start(String stream, Duration size, Duration step, Duration lag) {
        http.put()
                .uri("/streams/{stream}", stream)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("sizeSeconds", size.toSeconds(), "stepSeconds", step.toSeconds(),
                        "lagSeconds", lag.toSeconds()))
                .retrieve()
                .toBodilessEntity();
    }

    public Answer add(String stream, Event... events) {
        return http.post()
                .uri("/streams/{stream}/events", stream)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("events", events))
                .retrieve()
                .body(Answer.class);
    }

    /** All windows that have ended so far. */
    public List<Result> results(String stream) {
        return http.get()
                .uri("/streams/{stream}/results", stream)
                .retrieve()
                .body(Results.class).results();
    }

    /** @param time when it happened, not when it is sent */
    public record Event(@JsonFormat(shape = JsonFormat.Shape.STRING) Instant time, String key, long value) {}

    public record Result(Instant start, Instant end, String key, int count, long sum) {}

    /**
     * @param ended windows that are complete now
     * @param late  events whose windows were closed already. They are not counted
     */
    public record Answer(List<Result> ended, List<Event> late, Instant watermark) {}

    record Results(List<Result> results) {}
}
