package dev.pushkar.raft;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;

import java.net.ConnectException;
import java.net.http.HttpConnectTimeoutException;
import java.time.Duration;
import java.util.List;
import java.util.Optional;

/**
 * The whole cluster as one service. Every Raft client needs this part: only the
 * leader takes commands, and the leader can change at any time.
 *
 * <ol>
 *   <li>Ask the node that led the last time.</li>
 *   <li>It says "not the leader", or nobody is there: nothing has happened. Find
 *       the leader and try again, until the time is up.</li>
 *   <li>It says "unknown", or the answer does not come: <b>do not</b> try again.
 *       The command may be in the log already. The caller has to decide.</li>
 * </ol>
 */
public class RaftClusterService {

    /** The clock and the pause between two tries. A test brings its own. */
    interface Time {
        long millis();

        void pause(long millis) throws InterruptedException;
    }

    private static final Time REAL = new Time() {
        @Override public long millis() { return System.nanoTime() / 1_000_000; }

        @Override public void pause(long millis) throws InterruptedException { Thread.sleep(millis); }
    };

    private static final Logger log = LoggerFactory.getLogger(RaftClusterService.class);
    private static final long PAUSE = 50;

    private final List<RaftClient> nodes;
    private final Duration timeout;
    private final Time time;
    private volatile RaftClient lastLeader;

    public RaftClusterService(List<RaftClient> nodes, RaftProperties props) {
        this(nodes, props, REAL);
    }

    RaftClusterService(List<RaftClient> nodes, RaftProperties props, Time time) {
        this.nodes = List.copyOf(nodes);
        this.timeout = props.commandTimeout();
        this.time = time;
    }

    public List<RaftClient> nodes() { return nodes; }

    /**
     * Runs a command, for example {@code SET key value}. When this returns, most
     * nodes have it.
     *
     * @throws UnknownOutcomeException the command may be carried out or not
     * @throws IllegalStateException   nobody leads, or the command makes no sense.
     *                                 Nothing has happened
     */
    public RaftClient.CommandResult execute(String command) {
        long end = time.millis() + timeout.toMillis();
        while (true) {
            RaftClient leader = lastLeader;
            if (leader == null) {
                leader = waitForLeader(Duration.ofMillis(end - time.millis()));
            }
            RaftClient.CommandResult result = ask(leader, command);
            if (result.committed()) {
                lastLeader = leader;
                return result;
            }
            if (!result.refused()) {
                throw new IllegalStateException("The cluster did not take the command: " + result.error());
            }
            log.debug("{}: {}", leader.baseUrl(), result.error());
            lastLeader = null;
            if (time.millis() >= end) {
                throw new IllegalStateException("No leader took the command in " + timeout);
            }
            pause();
        }
    }

    private RaftClient.CommandResult ask(RaftClient node, String command) {
        try {
            RaftClient.CommandResult result = node.submitCommand(command);
            if (result.error() != null && result.error().startsWith("unknown")) {
                lastLeader = null;
                throw new UnknownOutcomeException(command, null);
            }
            return result;
        } catch (ResourceAccessException e) {
            lastLeader = null;
            if (e.getCause() instanceof ConnectException || e.getCause() instanceof HttpConnectTimeoutException) {
                return new RaftClient.CommandResult(false, 0, null, 0, "this node is off"); // it never got the command
            }
            throw new UnknownOutcomeException(command, e);
        }
    }

    /**
     * The node that leads in the newest term. There can be two that say so: an
     * old leader that is cut off does not know that it was replaced.
     */
    public Optional<RaftClient> findLeader() {
        RaftClient leader = null;
        int term = 0;
        for (RaftClient node : nodes) {
            try {
                RaftClient.NodeState state = node.getState();
                if (state != null && state.isLeader() && state.term() > term) {
                    leader = node;
                    term = state.term();
                }
            } catch (RestClientException e) {
                log.trace("{} does not answer: {}", node.baseUrl(), e.getMessage());
            }
        }
        return Optional.ofNullable(leader);
    }

    /**
     * Waits until somebody leads. After a crash that takes an election, so less
     * than a second.
     *
     * @throws IllegalStateException nobody leads after this time
     */
    public RaftClient waitForLeader(Duration atMost) {
        long end = time.millis() + atMost.toMillis();
        while (true) {
            Optional<RaftClient> leader = findLeader();
            if (leader.isPresent()) {
                return leader.get();
            }
            if (time.millis() >= end) {
                throw new IllegalStateException("No leader found. Are most nodes running?");
            }
            pause();
        }
    }

    private void pause() {
        try {
            time.pause(PAUSE);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for a leader", e);
        }
    }
}
