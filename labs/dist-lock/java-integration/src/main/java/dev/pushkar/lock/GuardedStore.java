package dev.pushkar.lock;

import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

/**
 * The database of the Go server. It turns away everybody who comes with an old token.
 *
 * <p>Send the token with every read, too. A worker reads the balance, takes something off and
 * saves the rest. After it has read, no older worker may change the balance any more.
 */
public class GuardedStore {

    private record Value(int value) {}
    private record Save(long token, int value) {}

    private final RestClient http;

    public GuardedStore(RestClient http) {
        this.http = http;
    }

    /** @throws LockStolenException when somebody else has had the lock in the meantime */
    public int read(String key, long token) {
        try {
            return http.get()
                    .uri("/data/{key}?token={token}", key, token)
                    .retrieve()
                    .body(Value.class).value();
        } catch (HttpClientErrorException.Conflict tooOld) {
            throw new LockStolenException(key, token, tooOld);
        }
    }

    /** @throws LockStolenException when somebody else has had the lock in the meantime */
    public void save(String key, long token, int value) {
        try {
            http.put()
                    .uri("/data/{key}", key)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new Save(token, value))
                    .retrieve()
                    .toBodilessEntity();
        } catch (HttpClientErrorException.Conflict tooOld) {
            throw new LockStolenException(key, token, tooOld);
        }
    }
}
