package dev.pushkar.queue;

import dev.pushkar.queue.QueueClient.Message;

import java.util.function.Consumer;

/**
 * Takes messages and does a job with each one. A {@code @SqsListener} or a
 * {@code @JmsListener} has this loop inside.
 *
 * <p>The message is deleted after the work, never before it. If the job throws,
 * or the program dies, the message comes back when its time is over. That is
 * all there is to a retry.
 *
 * <p>So a job can run twice for one message. It has to stand that.
 */
public class QueueWorker {

    private final QueueClient client;
    private final int waitSeconds;

    public QueueWorker(QueueClient client, int waitSeconds) {
        this.client = client;
        this.waitSeconds = waitSeconds;
    }

    /** Takes one batch. False: there was nothing, even after waiting. */
    public boolean work(String queue, Consumer<Message> job) {
        var messages = client.receive(queue, 10, waitSeconds);
        for (var message : messages) {
            try {
                job.accept(message);
            } catch (RuntimeException failed) {
                continue; // not deleted, so it comes back
            }
            client.delete(queue, message.receipt());
        }
        return !messages.isEmpty();
    }
}
