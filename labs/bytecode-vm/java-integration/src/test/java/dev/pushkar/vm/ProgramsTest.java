package dev.pushkar.vm;

import com.sun.source.util.JavacTask;
import org.junit.jupiter.api.Test;

import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.ToolProvider;
import java.io.IOException;
import java.net.URI;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ProgramsTest {

    /** The names of the instructions, without line numbers and operands. */
    private static List<String> instructions(String method) throws IOException {
        return Listing.of(Programs.class, method).stream()
                .map(line -> line.split("\\s+")[1])
                .toList();
    }

    @Test
    void a_sum_with_a_call_is_push_push_call_add() throws IOException {
        assertThat(instructions("plusDoubled"))
                .containsExactly("bipush", "iconst_5", "invokestatic", "iadd", "ireturn");
        assertThat(Programs.plusDoubled()).isEqualTo(110);
    }

    @Test
    void factorial_puts_n_on_the_stack_before_the_call_and_multiplies_after_it() throws IOException {
        assertThat(instructions("factorial")).containsSubsequence(
                "iload_0", "iload_0", "iconst_1", "isub", "invokestatic", "imul", "ireturn");
        assertThat(Programs.factorial(5)).isEqualTo(120);
    }

    @Test
    void every_call_opens_a_frame_even_at_the_very_end() {
        assertThat(Programs.countdown(5)).isZero();
        assertThat(Programs.openCalls(5)).isEqualTo(6);
        assertThat(Programs.openCalls(500)).isEqualTo(501);
    }

    @Test
    void too_many_open_calls_are_a_stack_overflow_error() {
        assertThatThrownBy(() -> Programs.countdown(10_000_000)).isInstanceOf(StackOverflowError.class);
    }

    @Test
    void a_lambda_has_a_copy_and_only_a_box_can_count() {
        var copy = Programs.counterWithACopy();
        assertThat(List.of(copy.getAsInt(), copy.getAsInt(), copy.getAsInt())).containsExactly(1, 1, 1);
        var box = Programs.counterWithABox();
        assertThat(List.of(box.getAsInt(), box.getAsInt(), box.getAsInt())).containsExactly(1, 2, 3);
    }

    @Test
    void the_compiler_refuses_a_lambda_that_changes_a_variable() throws IOException {
        assertThat(errorsIn("() -> count + 1")).isEmpty();
        assertThat(errorsIn("() -> ++count")).containsExactly("compiler.err.cant.ref.non.effectively.final.var");
    }

    private static List<String> errorsIn(String lambda) throws IOException {
        var source = """
                class Counter {
                    java.util.function.IntSupplier make() {
                        int count = 0;
                        return %s;
                    }
                }
                """.formatted(lambda);
        var file = new SimpleJavaFileObject(URI.create("string:///Counter.java"), JavaFileObject.Kind.SOURCE) {
            @Override
            public CharSequence getCharContent(boolean ignoreEncodingErrors) {
                return source;
            }
        };
        var found = new DiagnosticCollector<JavaFileObject>();
        var compiler = (JavacTask) ToolProvider.getSystemJavaCompiler()
                .getTask(null, null, found, null, null, List.of(file));
        // Check the code, and write no class file.
        compiler.analyze();
        return found.getDiagnostics().stream()
                .filter(diagnostic -> diagnostic.getKind() == Diagnostic.Kind.ERROR)
                .map(Diagnostic::getCode)
                .toList();
    }
}
