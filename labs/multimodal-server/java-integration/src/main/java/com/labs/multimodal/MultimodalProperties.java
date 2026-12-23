package com.labs.multimodal;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The settings under {@code multimodal} in application.yml. */
@ConfigurationProperties(prefix = "multimodal")
public record MultimodalProperties(String baseUrl, String model) {
    public MultimodalProperties {
        if (baseUrl == null) baseUrl = "http://localhost:8000";
        if (model == null)   model = "tiny-v3";
    }
}
