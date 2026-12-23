package dev.pushkar.btree;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

/**
 * The cache in {@link BTreeService}, with a mocked client. The one thing that
 * matters: after a put or a delete, no read gives the old value.
 */
@ExtendWith(MockitoExtension.class)
class BTreeServiceTest {

    @Mock
    private BTreeClient client;

    private BTreeService service;

    @BeforeEach
    void setUp() {
        var props = new BTreeProperties(
                "http://localhost:8080",
                new BTreeProperties.CacheProperties(1_000, Duration.ofMinutes(5))
        );
        service = new BTreeService(client, props);
    }

    // ── put ───────────────────────────────────────────────────────────────────

    @Test
    void put_calls_btree_client() {
        service.put("k", "v");
        verify(client).put("k", "v");
    }

    @Test
    void put_populates_cache_so_get_avoids_http() {
        service.put("cached-key", "cached-value");

        var result = service.get("cached-key");

        assertThat(result).contains("cached-value");
        verify(client, never()).get("cached-key");
    }

    // ── get ───────────────────────────────────────────────────────────────────

    @Test
    void get_returns_empty_when_key_absent() {
        when(client.get("missing")).thenReturn(Optional.empty());
        assertThat(service.get("missing")).isEmpty();
    }

    @Test
    void get_cache_miss_falls_back_to_client() {
        when(client.get("k")).thenReturn(Optional.of("from-btree"));
        var result = service.get("k");

        assertThat(result).contains("from-btree");
        verify(client).get("k");
    }

    @Test
    void get_second_call_hits_cache_not_client() {
        when(client.get("k")).thenReturn(Optional.of("v"));
        service.get("k"); // miss — populates cache
        service.get("k"); // hit — should not call client again

        verify(client, times(1)).get("k");
    }

    // ── delete ────────────────────────────────────────────────────────────────

    @Test
    void delete_evicts_cache_so_subsequent_get_falls_back() {
        service.put("del", "old-value"); // populate cache
        service.delete("del");            // evict + send to B+Tree

        when(client.get("del")).thenReturn(Optional.empty()); // B+Tree has no key
        var result = service.get("del");

        assertThat(result).isEmpty();
        verify(client).delete("del");
        verify(client).get("del"); // had to fall back because cache was evicted
    }

    @Test
    void delete_calls_btree_client() {
        service.delete("any-key");
        verify(client).delete("any-key");
    }

    // ── range ─────────────────────────────────────────────────────────────────

    @Test
    void range_returns_ordered_list_from_client() {
        var pairs = List.of(
                new BTreeClient.KeyValue("key:0001", "v1"),
                new BTreeClient.KeyValue("key:0002", "v2"),
                new BTreeClient.KeyValue("key:0003", "v3")
        );
        when(client.range("key:0001", "key:0003")).thenReturn(pairs);

        var result = service.range("key:0001", "key:0003");

        assertThat(result).hasSize(3);
        assertThat(result.get(0).key()).isEqualTo("key:0001");
        assertThat(result.get(2).key()).isEqualTo("key:0003");
        verify(client).range("key:0001", "key:0003");
    }

    @Test
    void range_bypasses_per_key_cache() {
        service.put("key:0001", "cached");
        // Range should still go to client, not serve from per-key cache
        when(client.range(any(), any())).thenReturn(List.of(
                new BTreeClient.KeyValue("key:0001", "from-btree")
        ));
        service.range("key:0001", "key:0001");
        verify(client).range("key:0001", "key:0001");
    }

    // ── write-through sequence ─────────────────────────────────────────────

    @Test
    void put_overwrite_updates_cache_to_latest() {
        service.put("k", "v1");
        service.put("k", "v2"); // overwrite

        var result = service.get("k");
        assertThat(result).contains("v2");
        verify(client, never()).get("k"); // always served from cache
    }

    // ── health ────────────────────────────────────────────────────────────────

    @Test
    void health_up_when_client_responds() {
        var status = new BTreeClient.HealthStatus("ok", "v3");
        when(client.health()).thenReturn(status);

        var health = service.health();
        assertThat(health.getStatus().getCode()).isEqualTo("UP");
        assertThat(health.getDetails()).containsEntry("engine", "v3");
        assertThat(health.getDetails()).containsEntry("readsFromCache", "0 of 0");
    }

    @Test
    void health_down_when_client_throws() {
        when(client.health()).thenThrow(new RuntimeException("connection refused"));

        var health = service.health();
        assertThat(health.getStatus().getCode()).isEqualTo("DOWN");
    }

    // ── cache stats ───────────────────────────────────────────────────────────

    @Test
    void cache_hits_are_counted() {
        when(client.get("k")).thenReturn(Optional.of("v"));
        assertThat(service.cacheHits()).isEqualTo("0 of 0"); // Caffeine's own hit rate says 100% here
        service.get("k"); // miss
        service.get("k"); // hit

        assertThat(service.cacheHits()).isEqualTo("1 of 2");
    }

    // ── two threads, and errors ───────────────────────────────────────────────

    /**
     * Before: delete() emptied the cache first and called the server second. A read
     * in between put the old value back, and it stayed there for ten minutes.
     */
    @Test
    void a_read_during_a_delete_does_not_bring_the_old_value_back() throws InterruptedException {
        var onServer = new AtomicReference<>("old");
        when(client.get("k")).thenAnswer(call -> Optional.ofNullable(onServer.get()));
        var reader = new Thread(() -> service.get("k"));
        doAnswer(call -> {
            reader.start();
            waitUntilItIsDoneOrStuck(reader);
            onServer.set(null);
            return null;
        }).when(client).delete("k");

        service.delete("k");
        reader.join();

        assertThat(service.get("k")).isEmpty();
    }

    /** Before: a slow read could overwrite the value of a put that came after it. */
    @Test
    void a_slow_read_does_not_bring_the_old_value_back() throws InterruptedException {
        var writer = new Thread(() -> service.put("k", "new"));
        when(client.get("k")).thenAnswer(call -> {
            writer.start(); // the server has answered, and the answer is on its way
            waitUntilItIsDoneOrStuck(writer);
            return Optional.of("old");
        });

        service.get("k");
        writer.join();

        assertThat(service.get("k")).contains("new");
    }

    @Test
    void after_a_failed_write_the_server_is_asked_again() {
        service.put("k", "old");
        doThrow(new RuntimeException("the answer got lost")).when(client).put("k", "new");
        assertThatThrownBy(() -> service.put("k", "new")).hasMessage("the answer got lost");

        when(client.get("k")).thenReturn(Optional.of("new")); // it had arrived
        assertThat(service.get("k")).contains("new");
    }

    private static void waitUntilItIsDoneOrStuck(Thread thread) {
        while (thread.getState() == Thread.State.RUNNABLE) {
            Thread.onSpinWait();
        }
    }
}
