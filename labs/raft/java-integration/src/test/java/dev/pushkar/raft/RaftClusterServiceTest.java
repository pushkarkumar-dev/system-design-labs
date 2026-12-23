package dev.pushkar.raft;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.ResourceAccessException;

import java.net.ConnectException;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Which node does the service ask, and when does it ask again? No server is needed. */
@ExtendWith(MockitoExtension.class)
class RaftClusterServiceTest {

    @Mock RaftClient node1;
    @Mock RaftClient node2;
    @Mock RaftClient node3;

    RaftClusterService service;
    long now;

    /** Time passes only when the service waits. So no test has to. */
    @BeforeEach
    void setUp() {
        var props = new RaftProperties(List.of("http://one", "http://two", "http://three"), Duration.ofSeconds(1));
        service = new RaftClusterService(List.of(node1, node2, node3), props, new RaftClusterService.Time() {
            @Override public long millis() { return now; }

            @Override public void pause(long millis) { now += millis; }
        });
    }

    static RaftClient.NodeState leader(int id, int term) {
        return new RaftClient.NodeState(id, "Leader", term, id, 5, 5, 5, true);
    }

    static RaftClient.NodeState follower(int id, int term) {
        return new RaftClient.NodeState(id, "Follower", term, 0, 5, 5, 5, false);
    }

    static RaftClient.CommandResult committed(int id) {
        return new RaftClient.CommandResult(true, id, null, 0, null);
    }

    static RaftClient.CommandResult error(int id, String error) {
        return new RaftClient.CommandResult(false, id, null, 0, error);
    }

    @Test
    void commandRoutesToLeader() {
        when(node1.getState()).thenReturn(follower(1, 3));
        when(node2.getState()).thenReturn(leader(2, 3));
        when(node3.getState()).thenReturn(follower(3, 3));
        when(node2.submitCommand("SET x 1")).thenReturn(committed(2));

        assertThat(service.execute("SET x 1").nodeId()).isEqualTo(2);
        assertThat(service.execute("SET x 1").committed()).isTrue();

        verify(node2, times(2)).submitCommand("SET x 1");
        verify(node2, times(1)).getState(); // it asked who leads only once
        verify(node1, never()).submitCommand(anyString());
        verify(node3, never()).submitCommand(anyString());
    }

    @Test
    void followerRedirectCausesLeaderDiscoveryAndRetry() {
        when(node2.getState()).thenReturn(leader(2, 3));
        when(node2.submitCommand("DEL old")).thenReturn(error(2, "not the leader"), committed(2));

        assertThat(service.execute("DEL old").committed()).isTrue();
        verify(node2, times(2)).submitCommand("DEL old");
    }

    @Test
    void afterARefusalTheNewLeaderGetsTheCommand() {
        when(node1.getState()).thenReturn(leader(1, 3), follower(1, 4));
        when(node3.getState()).thenReturn(follower(3, 3), leader(3, 4));
        when(node1.submitCommand("SET a 1")).thenReturn(error(1, "not the leader"));
        when(node3.submitCommand("SET a 1")).thenReturn(committed(3));

        assertThat(service.execute("SET a 1").nodeId()).isEqualTo(3);
        verify(node1, times(1)).submitCommand("SET a 1");
        verify(node3, times(1)).submitCommand("SET a 1");
    }

    /** During an election nobody leads for a moment. That is no reason to give up. */
    @Test
    void waitsForAnElection() {
        when(node1.getState()).thenReturn(follower(1, 3), follower(1, 3), leader(1, 4));
        when(node1.submitCommand("SET a 1")).thenReturn(committed(1));

        assertThat(service.execute("SET a 1").committed()).isTrue();
        assertThat(now).isEqualTo(100);
    }

    /** An old leader that is cut off still says that it leads. The newer term is right. */
    @Test
    void anOldLeaderIsNotTheLeader() {
        when(node1.getState()).thenReturn(leader(1, 3));
        when(node2.getState()).thenReturn(leader(2, 7));
        when(node3.getState()).thenReturn(follower(3, 7));

        assertThat(service.findLeader()).containsSame(node2);
    }

    /** The entry may be in the log already. A second try could do it twice. */
    @Test
    void anUnknownOutcomeIsNotTriedAgain() {
        when(node1.getState()).thenReturn(leader(1, 3));
        when(node1.submitCommand("SET a 1")).thenReturn(error(1, "unknown: it may still be carried out"));

        assertThatThrownBy(() -> service.execute("SET a 1")).isInstanceOf(UnknownOutcomeException.class);
        verify(node1, times(1)).submitCommand("SET a 1");
    }

    @Test
    void aLostAnswerIsUnknownToo() {
        when(node1.getState()).thenReturn(leader(1, 3));
        when(node1.submitCommand("SET a 1"))
                .thenThrow(new ResourceAccessException("timeout", new HttpTimeoutException("no answer")));

        assertThatThrownBy(() -> service.execute("SET a 1")).isInstanceOf(UnknownOutcomeException.class);
        verify(node1, times(1)).submitCommand("SET a 1");
    }

    /** Nobody was there to take the command. So it can go to another node. */
    @Test
    void aRefusedConnectionIsTriedAgain() {
        when(node1.getState()).thenReturn(leader(1, 3), follower(1, 4));
        when(node2.getState()).thenReturn(follower(2, 3), leader(2, 4));
        when(node1.submitCommand("SET a 1"))
                .thenThrow(new ResourceAccessException("refused", new ConnectException("refused")));
        when(node2.submitCommand("SET a 1")).thenReturn(committed(2));

        assertThat(service.execute("SET a 1").nodeId()).isEqualTo(2);
    }

    @Test
    void waitForLeaderTimesOutWhenNoLeaderExists() {
        when(node1.getState()).thenReturn(follower(1, 1));
        when(node2.getState()).thenReturn(follower(2, 1));
        when(node3.getState()).thenReturn(follower(3, 1));

        assertThatThrownBy(() -> service.waitForLeader(Duration.ofSeconds(3)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("No leader");
        assertThat(now).isEqualTo(3000);
    }

    @Test
    void allNodesDownThrowsOnExecute() {
        for (RaftClient node : List.of(node1, node2, node3)) {
            when(node.getState()).thenThrow(new ResourceAccessException("refused", new ConnectException("refused")));
        }
        assertThatThrownBy(() -> service.execute("SET z 9"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("No leader");
        assertThat(now).isEqualTo(1000);
    }

    /** Every node says that somebody else leads. That must not go on for ever. */
    @Test
    void givesUpWhenEveryLeaderRefuses() {
        when(node1.getState()).thenReturn(leader(1, 3));
        when(node1.submitCommand("SET a 1")).thenReturn(error(1, "not the leader"));

        assertThatThrownBy(() -> service.execute("SET a 1")).isInstanceOf(IllegalStateException.class);
        assertThat(now).isEqualTo(1000);
    }

    @Test
    void commandResultPreservesErrorMessage() {
        when(node1.getState()).thenReturn(leader(1, 5));
        when(node1.submitCommand("HELLO")).thenReturn(error(1, "write SET key value"));

        assertThatThrownBy(() -> service.execute("HELLO"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("write SET key value");
    }
}
