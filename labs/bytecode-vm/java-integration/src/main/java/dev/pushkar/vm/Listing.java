package dev.pushkar.vm;

import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.spi.ToolProvider;

/**
 * The instructions that the Java compiler really wrote for a method. They come
 * from {@code javap}, a tool of every JDK.
 */
public class Listing {

    public static List<String> of(Class<?> type, String method) throws IOException {
        return javap(type).lines()
                .dropWhile(line -> !line.contains(" " + method + "("))
                .skip(2) // the name of the method, and "Code:"
                .takeWhile(line -> !line.isBlank() && !line.equals("}"))
                .map(String::strip)
                .toList();
    }

    private static String javap(Class<?> type) throws IOException {
        var javap = ToolProvider.findFirst("javap")
                .orElseThrow(() -> new IllegalStateException("javap is part of the JDK, and this is only a JRE"));
        // A copy, because the class may be inside a jar.
        var copy = Files.createTempFile(type.getSimpleName(), ".class");
        try (var bytes = type.getResourceAsStream(type.getSimpleName() + ".class")) {
            Files.copy(bytes, copy, StandardCopyOption.REPLACE_EXISTING);
            var out = new StringWriter();
            javap.run(new PrintWriter(out), new PrintWriter(out), "-c", "-p", copy.toString());
            return out.toString();
        } finally {
            Files.delete(copy);
        }
    }
}
