package dev.pushkar.regex;

import dev.pushkar.regex.SafeRegex.Answer;
import org.junit.jupiter.api.Test;

import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class SafeRegexTest {

    private final SafeRegex safe = new SafeRegex(100_000);

    private Answer find(String pattern, String text) {
        return safe.find(Pattern.compile(pattern), text);
    }

    @Test
    void a_normal_search_gets_its_answer() {
        assertThat(find("^\\w+@\\w+\\.\\w+$", "ann@example.com")).isEqualTo(Answer.MATCH);
        assertThat(find("^\\w+@\\w+\\.\\w+$", "ann at example.com")).isEqualTo(Answer.NO_MATCH);
        assertThat(find("^[a-z]+$", "a".repeat(10_000))).isEqualTo(Answer.MATCH);
    }

    @Test
    void an_attack_ends_and_the_next_search_gets_its_answer() {
        for (int i = 0; i < 3; i++) {
            assertThat(find("^((a+)+)+$", "a".repeat(60) + "b")).isEqualTo(Answer.GAVE_UP);
        }
        assertThat(find("^[a-z]+$", "helloworld")).isEqualTo(Answer.MATCH);
    }

    @Test
    void a_long_text_can_not_fill_the_stack() {
        assertThat(new SafeRegex(Long.MAX_VALUE).find(Pattern.compile("(a|b)*c"), "a".repeat(200_000)))
                .isEqualTo(Answer.GAVE_UP);
    }

    @Test
    void every_further_a_doubles_the_work_of_an_evil_pattern() {
        for (int n = 10; n < 16; n++) {
            double growth = (double) RegexDemoApplication.reads("^((a+)+)+$", n + 1)
                    / RegexDemoApplication.reads("^((a+)+)+$", n);
            assertThat(growth).isBetween(1.8, 2.2);
        }
    }

    @Test
    void java_has_a_special_check_that_saves_the_most_famous_pattern() {
        assertThat(RegexDemoApplication.reads("^(a+)+$", 1000)).isLessThan(10_000_000);
        assertThat(find("^(a+)+$", "a".repeat(60) + "b")).isEqualTo(Answer.NO_MATCH);
    }
}
