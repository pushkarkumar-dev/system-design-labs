package dev.pushkar.regex;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import static org.assertj.core.api.Assertions.assertThat;

@ExtendWith(OutputCaptureExtension.class)
class RegexDemoApplicationTest {

    @Test
    void the_demo_shows_the_attack_and_the_limit(CapturedOutput output) {
        SpringApplication.run(RegexDemoApplication.class).close();
        assertThat(output).contains("^((a+)+)+$     in a^60b   GAVE_UP");
    }
}
