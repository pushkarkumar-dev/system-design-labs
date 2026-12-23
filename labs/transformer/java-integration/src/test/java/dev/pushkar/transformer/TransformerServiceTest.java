package dev.pushkar.transformer;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.client.RestClient;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** When an answer comes from the cache, and when it must not. */
@ExtendWith(MockitoExtension.class)
class TransformerServiceTest {

    private static final String ASK = "tea for ana. milk for ben. who gets milk?";

    @Mock TransformerClient client;

    private TransformerService withTemperature(double temperature) {
        var cache = new TransformerProperties.CacheProperties(500, Duration.ofMinutes(10));
        var props = new TransformerProperties(2, temperature, cache);
        return new TransformerService(client, props, RestClient.create("http://localhost:1"));
    }

    @Test
    void the_same_text_is_asked_only_once() {
        when(client.complete(ASK, 2, 0.0)).thenReturn("ben.");
        var service = withTemperature(0.0);

        assertThat(service.complete(ASK)).isEqualTo("ben.");
        assertThat(service.complete(ASK)).isEqualTo("ben.");

        verify(client, times(1)).complete(ASK, 2, 0.0);
        assertThat(service.cacheHits()).isEqualTo("1 of 2");
    }

    @Test
    void another_text_is_another_question() {
        var swapped = "tea for ben. milk for ana. who gets milk?";
        when(client.complete(ASK, 2, 0.0)).thenReturn("ben.");
        when(client.complete(swapped, 2, 0.0)).thenReturn("ana.");
        var service = withTemperature(0.0);

        assertThat(service.complete(ASK)).isEqualTo("ben.");
        assertThat(service.complete(swapped)).isEqualTo("ana.");
        assertThat(service.complete(ASK)).isEqualTo("ben.");
    }

    /** With dice every call may give another text. A cache would hide that. */
    @Test
    void an_answer_that_was_thrown_with_dice_is_not_kept() {
        when(client.complete(ASK, 2, 0.8)).thenReturn("ben.", "ana.");
        var service = withTemperature(0.8);

        assertThat(service.complete(ASK)).isEqualTo("ben.");
        assertThat(service.complete(ASK)).isEqualTo("ana.");
    }

    @Test
    void an_error_is_not_kept() {
        when(client.complete(ASK, 2, 0.0))
                .thenThrow(new IllegalStateException("no server"))
                .thenReturn("ben.");
        var service = withTemperature(0.0);

        assertThatThrownBy(() -> service.complete(ASK)).hasMessage("no server");
        assertThat(service.complete(ASK)).isEqualTo("ben.");
    }
}
