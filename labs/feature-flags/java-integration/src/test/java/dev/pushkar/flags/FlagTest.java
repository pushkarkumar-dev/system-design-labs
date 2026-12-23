package dev.pushkar.flags;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.pushkar.flags.Flag.Rule;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Java must decide like Go: the same user must not have the feature in one service and miss it in another. */
class FlagTest {

    record Seats(String flag, List<Integer> users, Map<String, Integer> names) {}

    @Test
    void the_seats_of_1000_users_are_the_same_as_in_go() throws IOException {
        var go = new ObjectMapper().readValue(Path.of("../examples/seats.json").toFile(), Seats.class);
        assertThat(go.users()).hasSize(1000);
        for (int i = 0; i < 1000; i++) {
            assertThat(Flag.seat("user-" + i, go.flag())).as("user-" + i).isEqualTo(go.users().get(i));
        }
        go.names().forEach((name, seat) -> assertThat(Flag.seat(name, go.flag())).as(name).isEqualTo(seat));
    }

    @Test
    void the_first_rule_that_fits_decides() {
        var flag = new Flag("new-checkout", false, List.of(
                new Rule(List.of("mallory"), null, 0, false),
                new Rule(null, "Example.com", 0, true),
                Rule.percent(30)), null);

        assertThat(flag.on(new User("mallory", "mallory@example.com"))).isFalse();
        assertThat(flag.on(new User("ana", "ana@EXAMPLE.com"))).isTrue();
        assertThat(flag.on(new User("", "ana@not-example.com"))).isFalse();
        assertThat(flag.on(new User("bob", ""))).as("seat 27").isTrue();
        assertThat(flag.on(new User("alice", ""))).as("seat 49").isFalse();
        assertThat(new Flag("x", true, null, null).on(User.UNKNOWN)).as("the default").isTrue();
    }

    @Test
    void an_unknown_visitor_has_no_seat() {
        assertThat(new Flag("new-checkout", false, List.of(Rule.percent(100)), null).on(User.UNKNOWN)).isFalse();
    }
}
