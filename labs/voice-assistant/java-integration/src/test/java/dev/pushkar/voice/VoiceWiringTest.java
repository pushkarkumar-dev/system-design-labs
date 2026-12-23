package dev.pushkar.voice;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = {"voice.demo=false", "voice.server=ws://example.test/ws"})
class VoiceWiringTest {

    @Autowired VoiceCalls calls;
    @Autowired VoiceProperties voice;

    @Test
    void the_bean_is_there_and_the_address_comes_from_the_properties() {
        assertThat(calls).isNotNull();
        assertThat(voice.server().getHost()).isEqualTo("example.test");
    }
}
