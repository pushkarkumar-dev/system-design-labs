package dev.pushkar.lock;

import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.OptionalLong;

/**
 * Asks the Go lock server.
 */
public class LockClient {

    private record Ask(long token, long ttl_ms) {}
    private record Token(long token) {}
    private record Done(boolean ok) {}

    private final RestClient http;

    public LockClient(RestClient http) {
        this.http = http;
    }

    /**
     * Asks once for the lock.
     *
     * @return the token, or empty when somebody else has the lock. The server says that with
     *         409, and RestClient makes an exception of it
     */
    public OptionalLong acquire(String key, Duration ttl) {
        try {
            var answer = http.post()
                    .uri("/locks/{key}", key)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new Ask(0, ttl.toMillis()))
                    .retrieve()
                    .body(Token.class);
            return OptionalLong.of(answer.token());
        } catch (HttpClientErrorException.Conflict busy) {
            return OptionalLong.empty();
        }
    }

    /** Makes the time longer. False means that it was over already. */
    public boolean renew(String key, long token, Duration ttl) {
        return http.post()
                .uri("/locks/{key}/renew", key)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Ask(token, ttl.toMillis()))
                .retrieve()
                .body(Done.class).ok();
    }

    /** Gives the lock back. False means that its time was over already. */
    public boolean release(String key, long token) {
        return http.method(HttpMethod.DELETE)
                .uri("/locks/{key}", key)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Token(token))
                .retrieve()
                .body(Done.class).ok();
    }
}
