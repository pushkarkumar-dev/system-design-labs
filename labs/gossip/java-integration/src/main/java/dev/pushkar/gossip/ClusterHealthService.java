package dev.pushkar.gossip;

import dev.pushkar.gossip.GossipClient.Member;
import dev.pushkar.gossip.GossipClient.Status;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.client.RestClientException;

import java.util.List;

/**
 * Keeps a copy of the member list and says whether the cluster is healthy.
 *
 * <p>When the gossip node does not answer, the old list stays: old addresses are
 * better than none. But {@code /actuator/health} says DOWN then, because nobody
 * knows any more whether the list is true.
 */
public class ClusterHealthService implements HealthIndicator {

    private final GossipClient client;
    private final GossipProperties props;

    private volatile List<Member> members = List.of();
    private volatile String problem = "the gossip node has not been asked yet";

    public ClusterHealthService(GossipClient client, GossipProperties props) {
        this.client = client;
        this.props = props;
    }

    /** Runs every {@code gossip.poll-interval}. */
    @Scheduled(fixedDelayString = "${gossip.poll-interval:PT2S}")
    public void refreshMembers() {
        try {
            members = client.getMembers();
            problem = null;
        } catch (RestClientException e) {
            problem = "the gossip node does not answer: " + e.getMessage();
        }
    }

    /** The nodes to send work to. */
    public List<Member> getLiveMembers() {
        return members.stream().filter(m -> m.status() == Status.ALIVE).toList();
    }

    private long count(Status status) {
        return members.stream().filter(m -> m.status() == status).count();
    }

    /**
     * UP when more than half of the members are alive. A node that sees fewer
     * is most likely cut off itself, together with a few others.
     */
    @Override
    public Health health() {
        long alive = count(Status.ALIVE);
        boolean enough = alive > members.size() * props.minLiveRatio();

        var health = problem == null && enough ? Health.up() : Health.down();
        if (problem != null) {
            health.withDetail("problem", problem);
        }
        return health
                .withDetail("alive", alive)
                .withDetail("suspect", count(Status.SUSPECT))
                .withDetail("dead", count(Status.DEAD))
                .build();
    }
}
