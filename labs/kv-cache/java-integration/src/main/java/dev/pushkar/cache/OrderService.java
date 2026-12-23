package dev.pushkar.cache;

import org.springframework.cache.annotation.CacheConfig;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Orders, with a cache in front of the database. There is no Redis in here: the
 * annotations work with every cache that Spring knows.
 */
@Service
@CacheConfig(cacheNames = "orders")
public class OrderService {

    private final OrderDatabase database;

    public OrderService(OrderDatabase database) {
        this.database = database;
    }

    /**
     * Asks the database only when the cache has no answer.
     *
     * <p>{@code unless}: "no such order" does not go into the cache. A null value
     * would be an error there, see {@code disableCachingNullValues}.
     */
    @Cacheable(key = "#id", unless = "#result == null")
    public Optional<Order> find(long id) {
        return database.find(id);
    }

    /** Runs every time, and puts what it returns into the cache. */
    @CachePut(key = "#order.id()")
    public Order save(Order order) {
        database.save(order);
        return order;
    }

    /** Without this, the cache would go on answering with an order that is gone. */
    @CacheEvict(key = "#id")
    public void delete(long id) {
        database.delete(id);
    }
}
