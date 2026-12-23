package dev.pushkar.clocks;

import dev.pushkar.clocks.HybridLogicalClock.Timestamp;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The same cases as in pkg/v3/clock_test.go of the Go code. */
class HybridLogicalClockTest {

    private static final long NOON = 1_800_000_000_000L;

    private long wall = NOON;
    private final HybridLogicalClock clock = new HybridLogicalClock(() -> wall);

    @Test
    void the_stamp_waits_while_the_clock_is_set_back() {
        assertThat(clock.now()).isEqualTo(new Timestamp(NOON, 0));
        assertThat(clock.now()).isEqualTo(new Timestamp(NOON, 1));
        wall = NOON - 1000;
        assertThat(clock.now()).isEqualTo(new Timestamp(NOON, 2));
        wall = NOON + 1;
        assertThat(clock.now()).isEqualTo(new Timestamp(NOON + 1, 0));
    }

    @Test
    void the_answer_is_higher_than_a_question_from_a_fast_clock() {
        assertThat(clock.receive(new Timestamp(NOON + 5_000, 3))).isEqualTo(new Timestamp(NOON + 5_000, 4));
    }

    @Test
    void a_message_from_too_far_ahead_is_refused_and_moves_nothing() {
        clock.now();
        assertThatThrownBy(() -> clock.receive(new Timestamp(9_999_999_999_999L, 0)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(clock.now()).isEqualTo(new Timestamp(NOON, 1));
        assertThat(clock.receive(new Timestamp(NOON + HybridLogicalClock.MAX_AHEAD, 0)).wall())
                .isEqualTo(NOON + HybridLogicalClock.MAX_AHEAD);
    }

    @Test
    void a_full_counter_does_not_run_backwards() {
        Timestamp last = clock.now();
        for (int i = 0; i < 200_000; i++) {
            Timestamp next = clock.now();
            assertThat(last.isLessThan(next)).isTrue();
            assertThat(next.counter()).isLessThanOrEqualTo(65_535);     // more does not fit into the Go stamp
            last = next;
        }
        assertThat(clock.receive(new Timestamp(NOON + 10, Integer.MAX_VALUE))).isEqualTo(new Timestamp(NOON + 11, 0));
    }
}
