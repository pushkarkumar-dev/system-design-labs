package dev.pushkar.cache;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.cache.autoconfigure.CacheAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.CacheManager;

import static org.assertj.core.api.Assertions.assertThat;

/** When the database is asked, and when not. With a cache in this process: no server needed. */
@SpringBootTest(
        classes = {CacheConfig.class, OrderService.class, OrderDatabase.class},
        properties = "spring.cache.type=simple")
@ImportAutoConfiguration(CacheAutoConfiguration.class)
class OrderServiceTest {

    @Autowired
    private OrderService orders;
    @Autowired
    private OrderDatabase database;
    @Autowired
    private CacheManager caches;

    private int before;

    @BeforeEach
    void emptyCache() {
        caches.getCache("orders").clear();
        before = database.reads();
    }

    private int reads() {
        return database.reads() - before;
    }

    @Test
    void only_the_first_read_asks_the_database() {
        database.save(new Order(1, "ana", "paid"));

        assertThat(orders.find(1)).contains(new Order(1, "ana", "paid"));
        assertThat(orders.find(1)).contains(new Order(1, "ana", "paid"));
        assertThat(reads()).isEqualTo(1);
    }

    @Test
    void an_update_goes_into_the_cache_too() {
        orders.save(new Order(2, "ben", "paid"));
        orders.save(new Order(2, "ben", "shipped"));

        assertThat(orders.find(2)).contains(new Order(2, "ben", "shipped"));
        assertThat(reads()).isZero();
    }

    @Test
    void a_deleted_order_does_not_live_on_in_the_cache() {
        orders.save(new Order(3, "cem", "paid"));
        orders.delete(3);

        assertThat(orders.find(3)).isEmpty();
    }

    @Test
    void no_such_order_is_not_remembered() {
        assertThat(orders.find(4)).isEmpty();
        database.save(new Order(4, "dia", "paid")); // somebody else adds it
        assertThat(orders.find(4)).contains(new Order(4, "dia", "paid"));
    }
}
