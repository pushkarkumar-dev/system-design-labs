package dev.pushkar.orchestrator;

import io.fabric8.kubernetes.client.Config;
import io.fabric8.kubernetes.client.ConfigBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/** Spring Boot finds this class through META-INF/spring/…AutoConfiguration.imports. */
@AutoConfiguration
@EnableConfigurationProperties(OrchestratorProperties.class)
public class OrchestratorAutoConfiguration {

    /** One client for the whole application: it keeps its connections open. Spring closes it at the end. */
    @Bean
    @ConditionalOnMissingBean
    public KubernetesClient kubernetesClient(OrchestratorProperties props) {
        // An empty config for the lab: your kubeconfig, with its password, stays out of it.
        var config = props.url().isBlank()
                ? new ConfigBuilder()
                : new ConfigBuilder(Config.empty()).withMasterUrl(props.url());
        return new KubernetesClientBuilder()
                .withConfig(config.withNamespace(props.namespace()).build())
                .build();
    }

    @Bean
    @ConditionalOnMissingBean
    public OrchestratorClient orchestratorClient(KubernetesClient kubernetes) {
        return new OrchestratorClient(kubernetes);
    }
}
