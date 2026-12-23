package dev.pushkar.container;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.DisabledOnOs;
import org.junit.jupiter.api.condition.OS;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Starts the wiring of the application with a small shell script in the place of
 * the program "container". The script shows what this side really sends.
 */
@DisabledOnOs(OS.WINDOWS)
class ContainerApplicationTest {

    @TempDir
    Path home;

    private ApplicationContextRunner app;

    @BeforeEach
    void start() {
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(ContainerAutoConfiguration.class))
                .withPropertyValues("container-lab.home=" + home);
    }

    private void program(String script) throws IOException {
        var file = home.resolve("container");
        Files.writeString(file, "#!/bin/sh\n" + script);
        assertThat(file.toFile().setExecutable(true)).isTrue();
    }

    @Test
    void it_sends_the_limits_and_every_word_of_the_command() throws IOException {
        program("for word in \"$@\"; do echo \"$word\"; done");
        app.withPropertyValues("container-lab.memory-mb=128", "container-lab.plan=true").run(context -> {
            var result = context.getBean(ContainerClient.class).run("echo", "two words; rm -rf /");
            assertThat(result.exitCode()).isZero();
            assertThat(result.output().lines()).containsExactly("run",
                    "-home", home.toAbsolutePath().normalize().toString(),
                    "-version", "3", "-memory", "128", "-processes", "20", "-plan",
                    "alpine", "echo", "two words; rm -rf /");
        });
    }

    @Test
    void an_error_is_an_answer_too() throws IOException {
        program("echo 'ls: /nothing: No such file or directory' >&2; exit 1");
        app.run(context -> assertThat(context.getBean(ContainerClient.class).run("ls", "/nothing"))
                .isEqualTo(new ContainerClient.Result(1, "ls: /nothing: No such file or directory\n")));
    }

    /** More than fits into the pipe between the two programs. */
    @Test
    void a_command_with_a_lot_to_say_does_not_stop() throws IOException {
        program("i=0; while [ $i -lt 20000 ]; do echo 'a line of text'; i=$((i+1)); done");
        app.run(context -> assertThat(context.getBean(ContainerClient.class).run("cat", "book").output()).hasSize(300_000));
    }

    @Test
    void a_command_that_takes_too_long_is_ended_properly() throws IOException {
        program("trap 'echo done > \"$(dirname \"$0\")/cleaned-up\"; exit 1' TERM; touch \"$(dirname \"$0\")/started\"; while :; do sleep 0.02; done");
        app.withPropertyValues("container-lab.timeout=1s").run(context -> {
            assertThatThrownBy(() -> context.getBean(ContainerClient.class).run("sleep", "100"))
                    .isInstanceOf(TimeoutException.class);
            assertThat(home.resolve("started")).exists();
            for (int i = 0; i < 200 && Files.notExists(home.resolve("cleaned-up")); i++) Thread.sleep(10);
            assertThat(home.resolve("cleaned-up")).exists();
        });
    }
}
