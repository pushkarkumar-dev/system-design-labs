package dev.pushkar.ratelimit;

import io.github.bucket4j.Bucket;
import io.github.bucket4j.TimeMeter;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** The events of the Go tests, with the same numbers as v1 has there. */
class Bucket4jComparisonTest {

    /** A clock that the test moves by hand. */
    private static class HandClock implements TimeMeter {
        private long nanos;

        void set(double seconds) {
            nanos = (long) (seconds * 1e9);
        }

        @Override
        public long currentTimeNanos() {
            return nanos;
        }

        @Override
        public boolean isWallClockBased() {
            return false;
        }
    }

    private final HandClock clock = new HandClock();

    private int send(Bucket bucket, int requests, double seconds) {
        clock.set(seconds);
        int in = 0;
        for (int i = 0; i < requests; i++) {
            if (bucket.tryConsume(1)) in++;
        }
        return in;
    }

    @Test
    void two_bursts_around_the_change_of_the_minute() {
        clock.set(59.9);
        var bucket = Bucket4jComparison.bucket(100, 100, clock);
        assertThat(send(bucket, 100, 59.9) + send(bucket, 100, 60.1)).isEqualTo(100);
    }

    @Test
    void a_full_bucket_and_what_drips_in_are_almost_twice_the_limit() {
        var bucket = Bucket4jComparison.bucket(100, 100, clock);
        int in = send(bucket, 150, 0);
        for (int second = 1; second < 60; second++) {
            in += send(bucket, 5, second);
        }
        assertThat(in).isEqualTo(198);
    }
}
