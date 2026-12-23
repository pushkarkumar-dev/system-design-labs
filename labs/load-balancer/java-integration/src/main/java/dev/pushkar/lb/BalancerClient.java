package dev.pushkar.lb;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;

/**
 * Asks the servers behind the load balancer. It knows one address, and it has no
 * second try of its own: that is the balancer's work.
 */
public class BalancerClient {

    private final RestClient http;

    public BalancerClient(String url, Duration timeout) {
        var factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build());
        factory.setReadTimeout(timeout);
        http = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    public Answer get(String path) {
        return send(HttpMethod.GET, path, "");
    }

    public Answer post(String path, String body) {
        return send(HttpMethod.POST, path, body);
    }

    /** How the servers are doing, as the balancer sees them. */
    public List<Server> servers() {
        return http.get().uri("/admin/servers").retrieve().body(new ParameterizedTypeReference<>() {});
    }

    private Answer send(HttpMethod method, String path, String body) {
        try {
            return http.method(method).uri(path).body(body).exchange((request, response) -> new Answer(
                    response.getStatusCode().value(), response.getHeaders().getFirst("X-Server")));
        } catch (ResourceAccessException e) {
            return new Answer(0, null); // the balancer itself did not answer
        }
    }

    public record Answer(int status, String server) {
        public boolean ok() { return status >= 200 && status < 300; }
    }

    public record Server(String url, int open, int fails, boolean out) {}
}
