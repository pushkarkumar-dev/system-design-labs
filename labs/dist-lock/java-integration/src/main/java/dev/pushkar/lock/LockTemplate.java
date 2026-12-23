package dev.pushkar.lock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.RestClientException;

import java.time.Duration;
import java.util.OptionalLong;
import java.util.function.LongFunction;

/**
 * Waits for a lock, does some work, and gives the lock back.
 */
public class LockTemplate {

    private static final Logger log = LoggerFactory.getLogger(LockTemplate.class);

    private final LockClient client;
    private final LockProperties props;

    public LockTemplate(LockClient client, LockProperties props) {
        this.client = client;
        this.props = props;
    }

    /** The same, with the time from the settings. */
    public <T> T run(String key, LongFunction<T> work) {
        return run(key, props.defaultTtl(), work);
    }

    /**
     * The work gets the token, and has to send it with everything that it reads and saves.
     *
     * <p>An annotation on the method would look nicer, but it would hide the token. The lock can
     * run out while the work goes on, for example in a long pause of the garbage collector.
     * Nobody in this program notices it. Only the database can, and only by the token.
     *
     * @throws LockBusyException when somebody else has the lock all the time
     */
    public <T> T run(String key, Duration ttl, LongFunction<T> work) {
        long token = waitFor(key, ttl);
        try {
            return work.apply(token);
        } finally {
            giveBack(key, token);
        }
    }

    private long waitFor(String key, Duration ttl) {
        for (int left = props.retryAttempts(); left > 0; left--) {
            OptionalLong token = client.acquire(key, ttl);
            if (token.isPresent()) return token.getAsLong();
            if (left > 1) pause(key);
        }
        throw new LockBusyException(key);
    }

    private void pause(String key) {
        try {
            Thread.sleep(props.retryDelay().toMillis());
        } catch (InterruptedException stop) {
            Thread.currentThread().interrupt();
            throw new LockBusyException(key);
        }
    }

    /** The work is done. When the lock cannot be given back, it runs out by itself. */
    private void giveBack(String key, long token) {
        try {
            if (!client.release(key, token)) {
                log.warn("the lock on {} had run out before the work was done (token {})", key, token);
            }
        } catch (RestClientException away) {
            log.warn("cannot give back the lock on {}, it runs out by itself: {}", key, away.getMessage());
        }
    }
}
