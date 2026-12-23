package dev.pushkar.obs;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Talks to the Go server of the lab: buys in its shop, sends it our pieces of a trace, and reads a trace back. */
public class ObsClient implements AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(ObsClient.class);

    private final RestClient http;

    /** One thread sends the pieces, and at most 1,000 wait. When there are more, the new ones are thrown away. */
    private final ThreadPoolExecutor sender = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(1_000), new ThreadPoolExecutor.DiscardPolicy());

    public ObsClient(RestClient http) {
        this.http = http;
    }

    public String buy(String customer, String item) {
        return http.post().uri("/buy?customer={c}&item={i}", customer, item).retrieve().body(String.class);
    }

    /** Never makes a customer wait, and never throws: watching a service must not break it. */
    public void send(Span span) {
        sender.execute(() -> {
            try {
                http.post().uri("/spans").body(span).retrieve().toBodilessEntity();
            } catch (RestClientException e) {
                log.warn("lost a piece of trace {}: {}", span.trace(), e.getMessage());
            }
        });
    }

    /** All pieces of one request, the first service first. */
    public List<Span> trace(String id) {
        return http.get().uri("/traces/{id}", id).retrieve().body(new ParameterizedTypeReference<>() {});
    }

    @Override
    public void close() {
        sender.shutdown();
    }
}
