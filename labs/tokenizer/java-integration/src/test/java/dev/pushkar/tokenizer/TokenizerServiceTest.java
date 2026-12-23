package dev.pushkar.tokenizer;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** The cache in front of the server. The client is a mock, so no server is needed. */
@ExtendWith(MockitoExtension.class)
class TokenizerServiceTest {

    @Mock
    private TokenizerClient client;
    private TokenizerService service;

    @BeforeEach
    void setUp() {
        var cache = new TokenizerProperties.CacheProperties(1_000, Duration.ofMinutes(10));
        service = new TokenizerService(client, new TokenizerProperties("http://localhost:8000", cache));
    }

    @Test
    void the_same_text_is_asked_once() {
        var answer = new TokenizerClient.TokenizeResult(List.of(279, 267), List.of("The", " dog"));
        when(client.encode("The dog")).thenReturn(answer);

        assertThat(service.tokenize("The dog")).isEqualTo(answer);
        assertThat(service.tokenize("The dog")).isEqualTo(answer);

        verify(client, times(1)).encode("The dog");
        assertThat(service.cacheHits()).isEqualTo("1 of 2");
    }

    @Test
    void after_a_new_training_the_old_numbers_are_gone() {
        when(client.encode("dog"))
                .thenReturn(new TokenizerClient.TokenizeResult(List.of(100, 111, 103), List.of("d", "o", "g")))
                .thenReturn(new TokenizerClient.TokenizeResult(List.of(262), List.of("dog")));

        assertThat(service.tokenize("dog").tokens()).containsExactly(100, 111, 103);
        service.forgetEverything();
        assertThat(service.tokenize("dog").tokens()).containsExactly(262);
    }
}
