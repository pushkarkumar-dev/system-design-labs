package dev.pushkar.cicd;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * @param runnerUrl the Go runner
 * @param timeout   how long we wait for a report. When we hang up, the runner cancels the run.
 */
@ConfigurationProperties("cicd")
public record CicdProperties(@DefaultValue("http://localhost:8090") String runnerUrl,
                             @DefaultValue("10m") Duration timeout) {
}
