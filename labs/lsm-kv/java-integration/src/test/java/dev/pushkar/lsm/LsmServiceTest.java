package dev.pushkar.lsm;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.ResourceAccessException;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The cache in front of the store, with a mocked client: no Rust server needed. */
@ExtendWith(MockitoExtension.class)
class LsmServiceTest {

    @Mock
    private LsmClient client;

    private LsmService service;

    @BeforeEach
    void setUp() {
        var props = new LsmProperties(
                "http://localhost:8080",
                new LsmProperties.CacheProperties(1_000, Duration.ofMinutes(5))
        );
        service = new LsmService(client, props);
    }

    @Test
    void a_value_that_was_just_written_comes_from_the_cache() {
        service.put("k", "v1");
        service.put("k", "v2");

        assertThat(service.get("k")).contains("v2");
        verify(client).put("k", "v1");
        verify(client).put("k", "v2");
        verify(client, never()).get(any());
    }

    @Test
    void only_the_first_read_asks_the_store() {
        when(client.get("k")).thenReturn(Optional.of("v"));

        assertThat(service.get("k")).contains("v");
        assertThat(service.get("k")).contains("v");

        verify(client, times(1)).get("k");
        assertThat(service.cacheHits()).isEqualTo("1 of 2");
    }

    @Test
    void a_missing_key_is_empty_and_is_not_cached() {
        when(client.get("missing")).thenReturn(Optional.empty(), Optional.of("written by somebody else"));

        assertThat(service.get("missing")).isEmpty();
        assertThat(service.get("missing")).contains("written by somebody else");
    }

    @Test
    void after_a_delete_the_cache_does_not_answer() {
        service.put("k", "v");
        service.delete("k");
        when(client.get("k")).thenReturn(Optional.empty());

        assertThat(service.get("k")).isEmpty();
        verify(client).delete("k");
    }

    @Test
    void after_a_put_that_failed_the_store_is_asked() {
        service.put("k", "old");
        doThrow(new ResourceAccessException("the answer got lost")).when(client).put("k", "new");
        assertThatThrownBy(() -> service.put("k", "new")).isInstanceOf(ResourceAccessException.class);

        when(client.get("k")).thenReturn(Optional.of("new"));
        assertThat(service.get("k")).contains("new");
    }

    @Test
    void after_a_delete_that_failed_the_store_is_asked() {
        service.put("k", "v");
        doThrow(new ResourceAccessException("the answer got lost")).when(client).delete("k");
        assertThatThrownBy(() -> service.delete("k")).isInstanceOf(ResourceAccessException.class);

        when(client.get("k")).thenReturn(Optional.empty());
        assertThat(service.get("k")).isEmpty();
    }

    @Test
    void health_shows_the_files_and_is_down_without_a_server() {
        when(client.health())
                .thenReturn(new LsmClient.HealthStatus("ok", List.of("5-5.sst", "1-4.sst")))
                .thenThrow(new ResourceAccessException("connection refused"));

        var up = service.health();
        assertThat(up.getStatus().getCode()).isEqualTo("UP");
        assertThat(up.getDetails()).containsEntry("files", List.of("5-5.sst", "1-4.sst"));
        assertThat(service.health().getStatus().getCode()).isEqualTo("DOWN");
    }
}
