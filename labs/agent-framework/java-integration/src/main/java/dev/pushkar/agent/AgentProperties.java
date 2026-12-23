package dev.pushkar.agent;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Where the agent runs, and which of its four versions answers.
 *
 * <pre>
 * agent:
 *   base-url: http://localhost:8001
 *   version: v3
 * </pre>
 */
@ConfigurationProperties(prefix = "agent")
public record AgentProperties(
        @DefaultValue("http://localhost:8001") String baseUrl,
        @DefaultValue("v3") String version
) {}
