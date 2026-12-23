package dev.pushkar.lock;

/**
 * The database has turned away an old token: the lock ran out, and somebody else has had it.
 * What this worker has read is out of date. It has to start again from the beginning.
 */
public class LockStolenException extends RuntimeException {

    public LockStolenException(String key, long token, Throwable cause) {
        super("token " + token + " for " + key + " is too old", cause);
    }
}
