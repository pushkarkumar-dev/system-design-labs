package dev.pushkar.discovery;

import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The servers of one service, always fresh. The registry sends a new list after
 * every change, so {@link #next()} asks nobody.
 *
 * <p>When the registry is down, the old list stays in use.
 */
public class ServiceList implements AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(ServiceList.class);

    private final String service;
    private final AtomicInteger turn = new AtomicInteger();
    private volatile List<Instance> servers = List.of();

    private final ScheduledExecutorService connection =
            Executors.newSingleThreadScheduledExecutor(work -> {
                var thread = new Thread(work, "registry-watch");
                thread.setDaemon(true);
                return thread;
            });

    /** Connects in the background. One run lasts as long as the connection. */
    public ServiceList(DiscoveryClient client, String service) {
        this.service = service;
        connection.scheduleWithFixedDelay(() -> watch(client), 0, 1, TimeUnit.SECONDS);
    }

    private void watch(DiscoveryClient client) {
        try {
            client.watch(service, this::update);
        } catch (RuntimeException e) { // nothing may escape, or there is no next run
            log.warn("no connection to the registry, using the old list: {}", e.getMessage());
        }
    }

    /**
     * An empty list most likely means that the registry has just restarted and
     * knows nobody yet. An old list is better than none.
     */
    void update(List<Instance> fresh) {
        if (!fresh.isEmpty()) {
            servers = fresh;
        }
    }

    /** The server for the next request, one after the other. */
    public Instance next() {
        var now = servers;
        if (now.isEmpty()) {
            throw new IllegalStateException("no server has registered for " + service);
        }
        return now.get(Math.floorMod(turn.getAndIncrement(), now.size()));
    }

    public List<Instance> servers() {
        return servers;
    }

    @Override
    public void close() {
        connection.shutdownNow();
    }
}
