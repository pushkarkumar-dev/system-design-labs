package dev.pushkar.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.TimeMeter;

import java.time.Duration;

/**
 * v1 of the Go lab, the token bucket, as a Java library: Bucket4j.
 *
 * <p>This is the in-process version. The bucket lives in the memory of this
 * application, so there is no trip over the network, and with four instances of
 * the application there are four buckets. Bucket4j can also keep its buckets in
 * Redis and other stores, which is what v3 of the lab does with its counters.
 */
public final class Bucket4jComparison {

    private Bucket4jComparison() {}

    /** A bucket for {@code size} tokens that gets {@code limit} new ones per minute, drop by drop. */
    public static Bucket bucket(long limit, long size, TimeMeter clock) {
        return Bucket.builder()
                .addLimit(Bandwidth.builder()
                        .capacity(size)
                        .refillGreedy(limit, Duration.ofMinutes(1))
                        .build())
                .withCustomTimePrecision(clock)
                .build();
    }
}
