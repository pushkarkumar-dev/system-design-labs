package dev.pushkar.inference;

import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.web.client.RestClient;
import reactor.core.publisher.Flux;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;

/**
 * The texts come through Spring AI, as they would from OpenAI. Only {@link #stats()} is our own.
 */
public class InferenceClient {

    private final ChatClient chat;
    private final RestClient http;

    public InferenceClient(ChatClient chat, RestClient http) {
        this.chat = chat;
        this.http = http;
    }

    /**
     * The text, piece by piece. Whoever cancels the Flux hangs up, and then the engine stops
     * writing and gives the memory to the next one. So pass the Flux on, do not collect it first.
     */
    public Flux<String> stream(String prompt) {
        return chat.prompt(prompt).stream().content();
    }

    /** The whole text, and how long it took until something was to be seen. */
    public Answer ask(String prompt) {
        long start = System.nanoTime();
        var first = new AtomicLong();
        String text = stream(prompt)
                .doOnNext(piece -> first.compareAndSet(0, System.nanoTime() - start))
                .collect(Collectors.joining())
                .block();
        return new Answer(text, Duration.ofNanos(first.get()), Duration.ofNanos(System.nanoTime() - start));
    }

    /** What the engine is doing right now. */
    public Stats stats() {
        return http.get().uri("/stats").retrieve().body(Stats.class);
    }

    public record Answer(String text, Duration toFirstToken, Duration total) {}

    /** The server writes {@code tokens_written}. Without the annotation Jackson misses the numbers and stops. Blocks: only v3 has them. */
    @JsonNaming(SnakeCaseStrategy.class)
    public record Stats(int waiting, int running, int slots, int slotsHeld, int slotsInUse, long passes,
                        long tokensRead, long tokensWritten, double tokensPerSecond,
                        Integer blocksFree, Integer preemptions) {}
}
