package dev.pushkar.columnar;

import java.util.List;
import java.util.stream.LongStream;

/** One row. The amount is in cents. */
public record Order(long id, long day, String city, long amount) {

    private static final List<String> CITIES = List.of("Berlin", "Lima", "Oslo", "Paris", "Wellington");

    /** The same orders as in the Rust lab: 500 on every day. */
    public static List<Order> sample(int rows) {
        return LongStream.range(0, rows)
                .mapToObj(i -> new Order(i + 1, i / 500 + 1, CITIES.get((int) (i * 7919 % 101 % 5)), i * 7919 % 9999 + 1))
                .toList();
    }
}
