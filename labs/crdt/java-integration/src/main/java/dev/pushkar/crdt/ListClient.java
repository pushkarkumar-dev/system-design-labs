package dev.pushkar.crdt;

import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

/**
 * Syncs a list with the Go server, which is one more phone.
 */
public class ListClient {

    private final RestClient http;

    public ListClient(String baseUrl) {
        var jdk = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(1))
                .build());
        jdk.setReadTimeout(Duration.ofSeconds(2));
        this.http = RestClient.builder().baseUrl(baseUrl).requestFactory(jdk).build();
    }

    /**
     * Sends this list to the server and merges the answer.
     *
     * <p>When the server is away, nothing is lost and nothing has to be repeated: the next sync
     * sends the whole copy again. It may also have worked and only the answer got lost. That is
     * fine too, because a copy can be merged twice.
     *
     * @return false when the server did not answer
     */
    public boolean sync(ShoppingList mine) {
        ShoppingList.Message theirs;
        try {
            theirs = http.post()
                    .uri("/sync")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(mine.message())
                    .retrieve()
                    .body(ShoppingList.Message.class);
        } catch (ResourceAccessException away) {
            return false;
        }
        mine.merge(theirs);
        return true;
    }
}
