package dev.pushkar.gossip;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Spring Boot auto-configuration for the gossip node.
 *
 * <p>An application with this module on the classpath can inject
 * {@link GossipClient} and {@link ClusterHealthService}. Spring Boot finds this
 * class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 * Without that file the application does not start.
 */
@AutoConfiguration
@EnableScheduling
@EnableConfigurationProperties(GossipProperties.class)
public class GossipAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public GossipClient gossipClient(GossipProperties props) {
        return new GossipClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public ClusterHealthService clusterHealthService(GossipClient client, GossipProperties props) {
        return new ClusterHealthService(client, props);
    }
}
