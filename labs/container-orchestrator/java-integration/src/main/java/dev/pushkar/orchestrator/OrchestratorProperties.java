package dev.pushkar.orchestrator;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param url       where the API server is. When it is empty, Fabric8 reads your
 *                  kubeconfig and talks to that cluster.
 * @param namespace the namespace for all pods
 */
@ConfigurationProperties(prefix = "orchestrator")
public record OrchestratorProperties(
        @DefaultValue("http://localhost:8080") String url,
        @DefaultValue("default") String namespace
) {}
