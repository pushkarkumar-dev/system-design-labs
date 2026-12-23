package dev.pushkar.pubsub;

import dev.pushkar.pubsub.PubSubClient.Message;

import java.util.function.Consumer;

/**
 * Takes messages out of a subscription and does a job with each one. A listener
 * annotation has this loop inside.
 *
 * <p>The answer comes after the work, never before it. If the program dies in
 * between, the broker hears nothing for 10 seconds and gives the message out
 * again. So a job can run twice for one message, and has to stand that.
 */
public class Subscriber {

    private final PubSubClient client;
    private final int waitSeconds;

    public Subscriber(PubSubClient client, int waitSeconds) {
        this.client = client;
        this.waitSeconds = waitSeconds;
    }

    /** Works until nothing comes any more. Returns how many jobs were done. */
    public int work(String subscription, Consumer<Message> job) {
        int done = 0;
        var messages = client.pull(subscription, waitSeconds);
        while (!messages.isEmpty()) {
            for (var message : messages) {
                try {
                    job.accept(message);
                } catch (RuntimeException failed) {
                    client.retry(subscription, message);
                    continue;
                }
                if (client.ack(subscription, message)) done++;
            }
            messages = client.pull(subscription, waitSeconds);
        }
        return done;
    }
}
