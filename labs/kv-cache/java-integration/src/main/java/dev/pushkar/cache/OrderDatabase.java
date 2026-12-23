package dev.pushkar.cache;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** Stands in for a real database, and counts how often it is asked. */
@Component
public class OrderDatabase {

    private final Map<Long, Order> rows = new ConcurrentHashMap<>();
    private final AtomicInteger reads = new AtomicInteger();

    Optional<Order> find(long id) {
        reads.incrementAndGet();
        return Optional.ofNullable(rows.get(id));
    }

    void save(Order order) {
        rows.put(order.id(), order);
    }

    void delete(long id) {
        rows.remove(id);
    }

    int reads() {
        return reads.get();
    }
}
