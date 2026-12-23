package dev.pushkar.embedding;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** The model the index is built with: a full name, never "the current one". */
@ConfigurationProperties(prefix = "embedding")
public record EmbeddingProperties(@DefaultValue("all-MiniLM-L6-v2") String model) {
}
