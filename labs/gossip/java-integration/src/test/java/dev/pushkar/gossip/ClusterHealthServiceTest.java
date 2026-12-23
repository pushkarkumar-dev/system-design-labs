package dev.pushkar.gossip;

import dev.pushkar.gossip.GossipClient.Member;
import dev.pushkar.gossip.GossipClient.Status;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.ResourceAccessException;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.boot.health.contributor.Status.DOWN;
import static org.springframework.boot.health.contributor.Status.UP;

/** The health rules, with a client that only plays the gossip node. */
@ExtendWith(MockitoExtension.class)
class ClusterHealthServiceTest {

    @Mock
    GossipClient client;

    ClusterHealthService service;

    @BeforeEach
    void setUp() {
        service = new ClusterHealthService(client, new GossipProperties(null, null, null));
    }

    private static List<Member> members(Status... statuses) {
        var list = new ArrayList<Member>();
        for (var status : statuses) {
            list.add(new Member("10.0.0." + (list.size() + 1) + ":7946", status, 0));
        }
        return list;
    }

    @Test
    void all_alive_is_up() {
        when(client.getMembers()).thenReturn(members(Status.ALIVE, Status.ALIVE, Status.ALIVE));
        service.refreshMembers();

        assertThat(service.health().getStatus()).isEqualTo(UP);
        assertThat(service.health().getDetails())
                .containsEntry("alive", 3L).containsEntry("suspect", 0L).containsEntry("dead", 0L);
    }

    @Test
    void most_dead_is_down() {
        when(client.getMembers()).thenReturn(members(Status.ALIVE, Status.DEAD, Status.DEAD));
        service.refreshMembers();

        assertThat(service.health().getStatus()).isEqualTo(DOWN);
    }

    @Test
    void a_suspect_does_not_count_as_alive() {
        when(client.getMembers()).thenReturn(members(Status.ALIVE, Status.SUSPECT, Status.SUSPECT));
        service.refreshMembers();

        assertThat(service.health().getStatus()).isEqualTo(DOWN);
        assertThat(service.getLiveMembers()).extracting(Member::addr).containsExactly("10.0.0.1:7946");
    }

    @Test
    void no_members_is_down() {
        when(client.getMembers()).thenReturn(List.of());
        service.refreshMembers();

        assertThat(service.health().getStatus()).isEqualTo(DOWN);
    }

    @Test
    void an_old_list_is_not_healthy() {
        when(client.getMembers())
                .thenReturn(members(Status.ALIVE, Status.ALIVE))
                .thenThrow(new ResourceAccessException("connection refused"));
        service.refreshMembers();
        assertThat(service.health().getStatus()).isEqualTo(UP);

        service.refreshMembers();

        assertThat(service.health().getStatus()).isEqualTo(DOWN);
        assertThat(service.health().getDetails()).containsKey("problem");
        assertThat(service.getLiveMembers()).hasSize(2);
    }

    @Test
    void nobody_has_asked_yet() {
        assertThat(service.health().getStatus()).isEqualTo(DOWN);
    }
}
