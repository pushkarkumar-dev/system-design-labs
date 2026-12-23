package dev.pushkar.tsdb;

import io.micrometer.core.instrument.Clock;
import org.springframework.boot.micrometer.metrics.autoconfigure.CompositeMeterRegistryAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.MetricsAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.export.simple.SimpleMetricsExportAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * Adds the registry to an application. Spring Boot then sends all its own metrics there too.
 *
 * <p>Spring Boot finds this class through the file
 * {@code META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports}. It has to
 * run before Boot looks which registries there are, as the registries that come with Boot do.
 */
@AutoConfiguration(
        after = MetricsAutoConfiguration.class,
        before = {CompositeMeterRegistryAutoConfiguration.class, SimpleMetricsExportAutoConfiguration.class})
@EnableConfigurationProperties(TsdbProperties.class)
public class TsdbAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public TsdbClient tsdbClient(TsdbProperties props) {
        return new TsdbClient(props.baseUrl());
    }

    @Bean
    @ConditionalOnMissingBean
    public TsdbMicrometerRegistry tsdbMicrometerRegistry(TsdbClient client, TsdbProperties props, Clock clock) {
        return new TsdbMicrometerRegistry(client, props, clock);
    }
}
