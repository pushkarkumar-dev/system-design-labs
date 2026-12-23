package dev.pushkar.rag;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** Everything under {@code rag.} in application.yml. */
@ConfigurationProperties(prefix = "rag")
public record RagProperties(
        @DefaultValue("http://localhost:8000") String serverUrl,
        @DefaultValue("v3") String version,
        @DefaultValue("3") int topK,
        @DefaultValue("http://localhost:8080/v1") String llmUrl,
        @DefaultValue("local-model") String model) {
}
