package dev.pushkar.tokenizer;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The JVM gives the same numbers as Python. No server is needed: the file and
 * the numbers below were made by the Python lab with
 * {@code python -m src.train data/sample.txt --vocab 400}.
 */
class LocalTokenizerTest {

    private static LocalTokenizer tokenizer;

    @BeforeAll
    static void open() throws Exception {
        tokenizer = new LocalTokenizer(Path.of("src/test/resources/tokenizer.json"));
    }

    @AfterAll
    static void close() {
        tokenizer.close();
    }

    @Test
    void the_same_numbers_as_in_python() {
        assertThat(tokenizer.encode("The dog. The dog!")).containsExactly(279, 267, 46, 322, 267, 33);
        assertThat(tokenizer.encode("Is that your dog?")).containsExactly(73, 115, 256, 324, 369, 114, 267, 63);
        assertThat(tokenizer.encode("don't log the catalog")).containsExactly(100, 111, 110, 366, 282, 103, 258, 293);
        assertThat(tokenizer.encode("hi 🙂")).containsExactly(104, 105, 32, 240, 159, 153, 130);
        assertThat(tokenizer.encode("")).isEmpty();
    }

    @Test
    void every_text_comes_back() {
        for (var text : List.of("The dog. The dog!", "  two  spaces ", "café 日本 🙂", "a\nb\tc")) {
            assertThat(tokenizer.decode(tokenizer.encode(text))).isEqualTo(text);
        }
    }

    /** Without {@code optTruncation(false)} DJL cuts a text after 512 tokens and only logs a warning. */
    @Test
    void a_long_text_is_not_cut() {
        assertThat(tokenizer.encode(" dog".repeat(5_000))).hasSize(5_000);
    }
}
