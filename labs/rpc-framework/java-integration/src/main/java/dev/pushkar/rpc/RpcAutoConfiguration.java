package dev.pushkar.rpc;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

import java.io.IOException;

/**
 * An application with this module on its classpath can inject {@link StockRoom}.
 * Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports},
 * and closes the client when the application ends.
 */
@AutoConfiguration
@EnableConfigurationProperties(RpcProperties.class)
public class RpcAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public RpcClient rpcClient(RpcProperties props) throws IOException {
        return new RpcClient(props.host(), props.port());
    }

    @Bean
    @ConditionalOnMissingBean
    public StockRoom stockRoom(RpcClient client, RpcProperties props) {
        return new StockRoom(client, props.timeout());
    }
}
