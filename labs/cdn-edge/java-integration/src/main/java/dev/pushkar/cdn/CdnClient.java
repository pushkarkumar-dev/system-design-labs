package dev.pushkar.cdn;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;

/** Thin HTTP client for the two paths that belong to the edge itself. */
public class CdnClient {

    private final RestClient http;

    public CdnClient(String edgeUrl, Duration timeout) {
        // The JDK client notices an answer that breaks off. The default one does not.
        var requests = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(timeout)
                .build());
        requests.setReadTimeout(timeout);
        this.http = RestClient.builder().baseUrl(edgeUrl).requestFactory(requests).build();
    }

    /**
     * Tells the edge to forget a page, in all cities and all languages.
     *
     * <p>Save the new page first and purge after that. The other way round, a
     * visitor who comes in between puts the old page back into the edge.
     *
     * @throws org.springframework.web.client.RestClientException when the edge does not answer
     */
    public void purge(String page) {
        http.delete().uri("/edge/purge?url={page}", page).retrieve().toBodilessEntity();
    }

    /** How the visitors got their pages: HIT, MISS, WAITED, STALE and so on, with a number for each. */
    @SuppressWarnings("unchecked")
    public Map<String, Integer> stats() {
        return http.get().uri("/edge/stats").retrieve().body(Map.class);
    }
}
