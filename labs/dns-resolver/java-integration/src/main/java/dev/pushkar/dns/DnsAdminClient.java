package dev.pushkar.dns;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.List;

/** Looks into the notebook of our resolver. */
public class DnsAdminClient {

    /** The questions of the clients, and how many questions to name servers they have cost. */
    public record Stats(long questions, long sent) { }

    /** One line of the notebook. The type is 0 when the name does not exist. */
    public record Note(String name, int type, String says, long seconds) { }

    private final RestClient http;

    public DnsAdminClient(String url, Duration timeout) {
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(timeout);
        requests.setReadTimeout(timeout);
        http = RestClient.builder().baseUrl(url).requestFactory(requests).build();
    }

    public Stats stats() {
        return http.get().uri("/stats").retrieve().body(Stats.class);
    }

    public List<Note> notes() {
        return http.get().uri("/notes").retrieve().body(new ParameterizedTypeReference<>() { });
    }

    /** After this, the next question goes the whole way from the root again. */
    public void forget() {
        http.delete().uri("/notes").retrieve().toBodilessEntity();
    }
}
