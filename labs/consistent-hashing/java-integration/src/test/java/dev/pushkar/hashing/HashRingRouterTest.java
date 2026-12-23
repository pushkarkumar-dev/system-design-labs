package dev.pushkar.hashing;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** The router with a client that only plays the ring server. */
@ExtendWith(MockitoExtension.class)
class HashRingRouterTest {

    @Mock
    HashRingClient client;

    HashRingRouter router;

    @BeforeEach
    void setUp() {
        var props = new HashRingProperties(
                "http://localhost:8080",
                new HashRingProperties.CacheProperties(1_000, Duration.ofMinutes(10)));
        router = new HashRingRouter(client, props);
    }

    private static HashRingClient.Route on(int first, int second) {
        return new HashRingClient.Route("cache.0" + first, "10.0.0." + first + ":6379",
                List.of(new HashRingClient.NodeInfo("cache.0" + second, "10.0.0." + second + ":6379")));
    }

    @Test
    void the_second_lookup_comes_from_the_cache() {
        when(client.route("user:42")).thenReturn(on(3, 1));

        assertThat(router.routeRequest("user:42")).isEqualTo("10.0.0.3:6379");
        assertThat(router.routeRequest("user:42")).isEqualTo("10.0.0.3:6379");

        verify(client, times(1)).route("user:42");
        assertThat(router.cacheHits()).isEqualTo("1 of 2");
    }

    @Test
    void servers_are_in_the_order_to_try_them() {
        when(client.route("user:42")).thenReturn(on(3, 1));

        assertThat(router.servers("user:42"))
                .extracting(HashRingClient.NodeInfo::node)
                .containsExactly("cache.03", "cache.01");
    }

    @Test
    void a_new_server_makes_the_router_ask_again() {
        when(client.route("item:1")).thenReturn(on(1, 2), on(6, 1));

        router.routeRequest("item:1");
        router.addNode("cache.06", "10.0.0.6:6379");

        assertThat(router.routeRequest("item:1")).isEqualTo("10.0.0.6:6379");
        verify(client).addNode("cache.06", "10.0.0.6:6379");
    }

    @Test
    void a_removed_server_makes_the_router_ask_again() {
        when(client.route("item:1")).thenReturn(on(2, 3), on(3, 1));

        router.routeRequest("item:1");
        router.removeNode("cache.02");

        assertThat(router.routeRequest("item:1")).isEqualTo("10.0.0.3:6379");
        verify(client).removeNode("cache.02");
    }

    @Test
    void no_lookups_yet_is_not_a_perfect_cache() {
        assertThat(router.cacheHits()).isEqualTo("0 of 0");
    }

    @Test
    void health_is_up_when_the_ring_server_answers() {
        when(client.health()).thenReturn(new HashRingClient.HealthStatus("ok", 5));

        var health = router.health();

        assertThat(health.getStatus().getCode()).isEqualTo("UP");
        assertThat(health.getDetails()).containsEntry("nodes", 5);
    }

    @Test
    void health_is_down_when_it_does_not() {
        when(client.health()).thenThrow(new RuntimeException("connection refused"));

        assertThat(router.health().getStatus().getCode()).isEqualTo("DOWN");
    }
}
