package dev.pushkar.cache;

import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.serializer.Jackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair;

import java.time.Duration;

/**
 * How the orders lie in the cache. Spring Boot does the rest: it sees Jedis and
 * {@code spring.cache.type=redis}, and connects to the host and port in
 * application.yml. Nothing in here knows that the server is not a real Redis.
 */
@Configuration
@EnableCaching
public class CacheConfig {

    @Bean
    RedisCacheConfiguration ordersInTheCache() {
        var json = new Jackson2JsonRedisSerializer<>(Order.class);
        return RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofMinutes(5))   // goes out as: SET key value PX 300000
                .disableCachingNullValues()
                .serializeValuesWith(SerializationPair.fromSerializer(json));
    }
}
