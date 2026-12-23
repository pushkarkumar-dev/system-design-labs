package dev.pushkar.lock;

/** Somebody else has had the lock all the time. The work was not done. */
public class LockBusyException extends RuntimeException {

    public LockBusyException(String key) {
        super("somebody else has the lock on " + key);
    }
}
