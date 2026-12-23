package dev.pushkar.container;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Runs a command in a container of this lab, and waits for its end. */
public class ContainerClient {

    private final ContainerProperties props;

    public ContainerClient(ContainerProperties props) {
        this.props = props;
    }

    /** Every word is a word of its own. No shell reads them, so nobody can add a second command. */
    public Result run(String... command) throws IOException, InterruptedException, TimeoutException {
        var process = new ProcessBuilder(line(command)).redirectErrorStream(true).start();

        // Read while it runs: when nobody reads, a program with a lot to say stops in the middle.
        var output = CompletableFuture.supplyAsync(() -> read(process));
        if (!process.waitFor(props.timeout().toMillis(), TimeUnit.MILLISECONDS)) {
            process.destroy(); // SIGTERM. The program ends the container and cleans up
            throw new TimeoutException(command[0] + " took longer than " + props.timeout());
        }
        return new Result(process.exitValue(), output.join());
    }

    private List<String> line(String... command) {
        var home = Path.of(props.home()).toAbsolutePath().normalize();
        var line = new ArrayList<>(List.of(home.resolve("container").toString(), "run",
                "-home", home.toString(),
                "-version", String.valueOf(props.version()),
                "-memory", String.valueOf(props.memoryMb()),
                "-processes", String.valueOf(props.processes())));
        if (props.plan()) line.add("-plan");
        line.add(props.image());
        line.addAll(List.of(command));
        return line;
    }

    private static String read(Process process) {
        try (var in = process.getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public record Result(int exitCode, String output) {}
}
