package dev.pushkar.faas;

import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.BitSet;
import java.util.function.Function;

/**
 * The function of this lab, in Java. Spring Cloud Function makes POST
 * /primesFunction out of it, and with another adapter the same class runs on a
 * cloud platform.
 *
 * <p>It has the same three parts as in Go: the constructor is Init, {@code apply}
 * is Handle, and {@code start} is Restored.
 */
@Component
public class PrimesFunction implements Function<String, String>, SmartLifecycle {

    private static final int LIMIT = 200_000;

    private final BitSet prime = new BitSet(LIMIT + 1);
    private SecureRandom random; // null until start: a photo must not have it
    private boolean running;

    /** Runs once, when the program starts. In a photo, all of this work is done already. */
    public PrimesFunction() {
        for (int n = 2; n <= LIMIT; n++) {
            if (isPrime(n)) prime.set(n);
        }
    }

    /** Runs for every call. */
    @Override
    public String apply(String input) {
        int n = Integer.parseInt(input.trim());
        return n + (prime.get(n) ? " is a prime" : " is not a prime")
                + ", ticket " + Integer.toUnsignedString(random.nextInt());
    }

    /**
     * Runs at the start, and once more after every restore: Spring stops all of
     * these beans before a checkpoint, and starts them again afterwards. So the
     * things that must be new in every copy belong here.
     */
    @Override
    public void start() {
        random = new SecureRandom();
        running = true;
    }

    @Override
    public void stop() {
        random = null;
        running = false;
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    private static boolean isPrime(int n) {
        for (int d = 2; d * d <= n; d++) {
            if (n % d == 0) return false;
        }
        return true;
    }
}
