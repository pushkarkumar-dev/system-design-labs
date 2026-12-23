package dev.pushkar.docdb;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The settings under {@code doc-db} in application.yml. */
@ConfigurationProperties("doc-db")
public record DocumentDbProperties(
        /** Base URL of the Rust document database. */
        String baseUrl
) {
    public DocumentDbProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8080";
    }
}
