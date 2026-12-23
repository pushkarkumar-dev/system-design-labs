package dev.pushkar.flags;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.web.client.RestClientException;

import java.util.concurrent.ThreadLocalRandom;

/** Keeps a line to the server open while the application runs, and calls again when it breaks. */
class FlagListener implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(FlagListener.class);

    private final FlagClient client;
    private volatile Thread thread;

    FlagListener(FlagClient client) {
        this.client = client;
    }

    /** Gives the server two seconds for the first list. Without it, the application starts with every flag off. */
    @Override
    public void start() {
        thread = new Thread(this::listen, "flags");
        thread.setDaemon(true);
        thread.start();
        for (int i = 0; i < 200 && !client.ready(); i++) {
            pause(10);
        }
        if (!client.ready()) {
            log.warn("no flags yet: every feature is off until the server answers");
        }
    }

    private void listen() {
        while (isRunning()) {
            try {
                client.hear();
                log.info("the flag server hung up, calling again");
            } catch (RestClientException e) {
                log.warn("no line to the flag server, calling again: {}", e.getMessage());
            }
            pause(ThreadLocalRandom.current().nextInt(500, 1500));   // not all applications in the same second
        }
    }

    private static void pause(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public void stop() {
        thread = null;
    }

    @Override
    public boolean isRunning() {
        return thread != null;
    }

    @Override
    public int getPhase() {
        return Integer.MIN_VALUE;   // before the web server takes requests
    }
}
