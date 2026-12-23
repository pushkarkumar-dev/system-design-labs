package dev.pushkar.ws;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;

/**
 * Makes an application one phone in the gateway. It joins a room, and whatever
 * happens there arrives at every method with
 * {@code @EventListener void on(WsGatewayClient.Event event)}.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports},
 * and hangs up when the application ends.
 */
@AutoConfiguration
@EnableConfigurationProperties(WsGatewayProperties.class)
public class WsGatewayAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public WsGatewayClient wsGatewayClient(WsGatewayProperties gateway, ApplicationEventPublisher events) {
        return new WsGatewayClient(gateway, events::publishEvent);
    }
}
