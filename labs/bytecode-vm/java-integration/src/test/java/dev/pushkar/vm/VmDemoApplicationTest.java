package dev.pushkar.vm;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import static org.assertj.core.api.Assertions.assertThat;

@ExtendWith(OutputCaptureExtension.class)
class VmDemoApplicationTest {

    @Test
    void the_demo_shows_what_the_jvm_does(CapturedOutput output) {
        SpringApplication.run(VmDemoApplication.class).close();
        assertThat(output).contains(
                "calls that are open at the end of countdown(5): 6",
                "countdown(10000000): StackOverflowError",
                "a lambda with a copy: 1, 1, 1",
                "a lambda with a box:  1, 2, 3");
    }
}
