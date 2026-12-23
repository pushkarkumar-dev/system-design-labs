package dev.pushkar.raft;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

/**
 * <pre>
 * raft:
 *   node-urls:
 *     - http://localhost:8080
 *     - http://localhost:8081
 *     - http://localhost:8082
 *   command-timeout: 5s
 * </pre>
 */
@ConfigurationProperties(prefix = "raft")
public record RaftProperties(
        /** All nodes of the cluster. */
        List<String> nodeUrls,
        /**
         * How long to wait for an answer, and how long to look for a leader. It has
         * to be longer than the 3 seconds after which the server says "unknown".
         */
        Duration commandTimeout) {

    public RaftProperties {
        if (nodeUrls == null || nodeUrls.isEmpty()) {
            throw new IllegalArgumentException("raft.node-urls must contain at least one URL");
        }
        if (commandTimeout == null) {
            commandTimeout = Duration.ofSeconds(5);
        }
    }
}
