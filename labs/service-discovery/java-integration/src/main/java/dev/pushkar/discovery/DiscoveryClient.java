package dev.pushkar.discovery;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.function.Consumer;

/**
 * Thin HTTP client for the registry, written in Go.
 *
 * <p>{@link RestClient} throws a RestClientException on any answer that is not
 * 2xx, so there is no status to check by hand.
 */
public class DiscoveryClient {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final RestClient http;

    public DiscoveryClient(String baseUrl) {
        var connections = new SimpleClientHttpRequestFactory();
        connections.setConnectTimeout(Duration.ofSeconds(2));
        // The registry writes to a watcher every ten seconds, also when nothing
        // has changed. Half a minute of silence means that the line is dead.
        connections.setReadTimeout(Duration.ofSeconds(30));
        this.http = RestClient.builder().baseUrl(baseUrl).requestFactory(connections).build();
    }

    /** Write a server in, or renew its lease. */
    public void register(Instance server) {
        http.put()
                .uri("/services/{service}/{id}", server.service(), server.id())
                .contentType(MediaType.APPLICATION_JSON)
                .body(server)
                .retrieve()
                .toBodilessEntity();
    }

    /** Take a server out. */
    public void deregister(Instance server) {
        http.delete()
                .uri("/services/{service}/{id}", server.service(), server.id())
                .retrieve()
                .toBodilessEntity();
    }

    /** The servers of a service right now. */
    public List<Instance> getInstances(String service) {
        return http.get()
                .uri("/services/{service}", service)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    /**
     * Gives the list to {@code onChange} right away, and again after every change.
     * Returns when the registry closes the connection.
     */
    public void watch(String service, Consumer<List<Instance>> onChange) {
        http.get().uri("/services/{service}/watch", service).exchange((request, response) -> {
            if (response.getStatusCode().isError()) {
                throw new IOException("the registry answers " + response.getStatusCode());
            }
            var lines = new BufferedReader(
                    new InputStreamReader(response.getBody(), StandardCharsets.UTF_8));
            for (String line; (line = lines.readLine()) != null; ) {
                if (line.startsWith("data: ")) {
                    onChange.accept(JSON.readValue(line.substring(6), new TypeReference<>() {}));
                }
            }
            return null;
        });
    }

    /**
     * One server of a service.
     *
     * @param id   stays the same when the server starts again
     * @param addr where requests go, host:port
     */
    public record Instance(String service, String id, String addr) {}
}
