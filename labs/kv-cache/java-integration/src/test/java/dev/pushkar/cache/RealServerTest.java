package dev.pushkar.cache;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.cache.autoconfigure.CacheAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.exceptions.JedisDataException;
import redis.clients.jedis.params.SetParams;

import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Jedis and Spring against the Rust server. It has to run already:
 *
 * <pre>
 * cargo run --release -- --port 6380
 * KV_CACHE_PORT=6380 mvn test
 * </pre>
 */
@EnabledIfEnvironmentVariable(named = "KV_CACHE_PORT", matches = "\\d+")
@SpringBootTest(
        classes = {CacheConfig.class, OrderService.class, OrderDatabase.class},
        properties = {"spring.cache.type=redis", "spring.data.redis.port=${KV_CACHE_PORT}"})
@ImportAutoConfiguration({DataRedisAutoConfiguration.class, CacheAutoConfiguration.class})
class RealServerTest {

    @Autowired
    private OrderService orders;
    @Autowired
    private OrderDatabase database;

    private static Jedis connect() {
        return new Jedis("localhost", Integer.parseInt(System.getenv("KV_CACHE_PORT")));
    }

    @Test
    void jedis_does_not_notice_a_difference() {
        try (var jedis = connect()) {
            assertThat(jedis.ping()).isEqualTo("PONG");
            assertThat(jedis.set("a", "1")).isEqualTo("OK");
            assertThat(jedis.get("a")).isEqualTo("1");
            assertThat(jedis.ttl("a")).isEqualTo(-1);

            jedis.setex("b", 300, "2");
            jedis.set("c", "3", SetParams.setParams().px(1500));
            assertThat(jedis.ttl("b")).isEqualTo(300);
            assertThat(jedis.pttl("c")).isBetween(1L, 1500L);

            assertThat(jedis.expire("a", 60)).isEqualTo(1);
            assertThat(jedis.exists("a", "b", "nobody")).isEqualTo(2);
            assertThat(jedis.del("a", "b", "c")).isEqualTo(3);
            assertThat(jedis.get("a")).isNull();
        }
    }

    @Test
    void a_value_can_be_any_bytes() {
        var bytes = new byte[] {(byte) 0xAC, (byte) 0xED, 0, '\r', '\n', (byte) 0xFF};
        try (var jedis = connect()) {
            jedis.set("bytes".getBytes(), bytes);
            assertThat(jedis.get("bytes".getBytes())).isEqualTo(bytes);
        }
    }

    @Test
    void many_commands_can_go_out_at_once() {
        try (var jedis = connect(); var pipeline = jedis.pipelined()) {
            var answers = IntStream.range(0, 500).mapToObj(i -> pipeline.setex("many:" + i % 50, 60, "" + i)).toList();
            pipeline.sync();
            assertThat(answers).allMatch(answer -> answer.get().equals("OK"));
        }
    }

    @Test
    void what_the_server_can_not_do_is_an_error() {
        try (var jedis = connect()) {
            jedis.set("lock", "ana");
            assertThatThrownBy(() -> jedis.set("lock", "ben", SetParams.setParams().nx()))
                    .isInstanceOf(JedisDataException.class);
            assertThat(jedis.get("lock")).isEqualTo("ana");
        }
    }

    @Test
    void spring_keeps_orders_in_it() {
        orders.save(new Order(1, "ana", "paid"));
        int before = database.reads();
        assertThat(orders.find(1)).contains(new Order(1, "ana", "paid"));
        assertThat(database.reads()).isEqualTo(before);

        try (var jedis = connect()) {
            assertThat(jedis.get("orders::1")).isEqualTo("{\"id\":1,\"customer\":\"ana\",\"status\":\"paid\"}");
            assertThat(jedis.ttl("orders::1")).isBetween(290L, 300L);
        }

        orders.delete(1);
        assertThat(orders.find(1)).isEmpty();
    }
}
