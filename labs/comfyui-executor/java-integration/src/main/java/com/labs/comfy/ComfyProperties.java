package com.labs.comfy;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/** The settings under {@code comfy} in application.yml. */
@ConfigurationProperties(prefix = "comfy")
public record ComfyProperties(
        @DefaultValue("http://localhost:8000") String baseUrl,
        @DefaultValue("2m") Duration timeout,
        @DefaultValue("100ms") Duration pause) {}
