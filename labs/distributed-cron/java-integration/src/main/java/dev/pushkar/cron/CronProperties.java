package dev.pushkar.cron;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param url  where this lab's server is
 * @param name every instance needs its own, to see who has sent a report
 * @param when a cron expression. Spring puts the seconds in front
 */
@ConfigurationProperties(prefix = "cron")
public record CronProperties(
        @DefaultValue("http://localhost:8080") String url,
        @DefaultValue("java-1") String name,
        @DefaultValue("*/20 * * * * *") String when
) {}
