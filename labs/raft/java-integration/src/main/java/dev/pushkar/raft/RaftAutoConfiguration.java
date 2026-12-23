package dev.pushkar.raft;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * An application with this module on its classpath can inject
 * {@link RaftClusterService}. Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}.
 */
@AutoConfiguration
@EnableConfigurationProperties(RaftProperties.class)
public class RaftAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public RaftClusterService raftClusterService(RaftProperties props) {
        var nodes = props.nodeUrls().stream()
                .map(url -> new RaftClient(url, props.commandTimeout()))
                .toList();
        return new RaftClusterService(nodes, props);
    }
}
