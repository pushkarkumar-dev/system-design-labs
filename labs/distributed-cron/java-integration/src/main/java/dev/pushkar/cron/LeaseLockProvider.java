package dev.pushkar.cron;

import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.core.SimpleLock;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

/**
 * Lets ShedLock keep its locks in this lab's server. In production you take one
 * of its own providers, for a database that you have already.
 */
public class LeaseLockProvider implements LockProvider {

    private final RestClient server;

    public LeaseLockProvider(RestClient server) {
        this.server = server;
    }

    @Override
    public Optional<SimpleLock> lock(LockConfiguration lock) {
        var holder = UUID.randomUUID().toString();
        if (!lease(lock.getName(), holder, lock.getLockAtMostFor())) {
            return Optional.empty(); // another program was first
        }
        // After the work it goes back, but not before lockAtLeastFor is over. The clocks of
        // two machines are never the same, and the other one may only now see nine o'clock.
        return Optional.of(() -> lease(lock.getName(), holder,
                Duration.between(ClockProvider.now(), lock.getUnlockTime())));
    }

    private boolean lease(String name, String holder, Duration time) {
        var answer = server.post()
                .uri("/leases/{name}?holder={holder}&seconds={seconds}", name, holder, time.toMillis() / 1000.0)
                .retrieve()
                .onStatus(status -> status.isSameCodeAs(HttpStatus.CONFLICT), (request, response) -> {})
                .toBodilessEntity();
        return answer.getStatusCode().is2xxSuccessful();
    }
}
