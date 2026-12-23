package dev.pushkar.raft;

/**
 * Nobody can say whether this command is carried out. The leader took it and
 * then fell silent: the entry may be on most nodes, or it may be thrown away.
 *
 * <p>{@code SET x 1} can simply be sent again, because doing it twice changes
 * nothing. "Pay 40" cannot: put an id of your own into such a command, and let
 * the receiver skip the ids that it has seen.
 */
public class UnknownOutcomeException extends RuntimeException {

    public UnknownOutcomeException(String command, Throwable cause) {
        super("Unknown whether this is carried out: " + command, cause);
    }
}
