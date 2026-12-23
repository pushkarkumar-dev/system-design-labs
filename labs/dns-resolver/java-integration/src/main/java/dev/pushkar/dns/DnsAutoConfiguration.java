package dev.pushkar.dns;

import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

import java.io.IOException;

/** An application with this library on its classpath can use both clients. */
@AutoConfiguration
@EnableConfigurationProperties(DnsProperties.class)
public class DnsAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    DnsClient dnsClient(DnsProperties properties) throws IOException {
        return new DnsClient(properties.host(), properties.port(), properties.timeout());
    }

    @Bean
    @ConditionalOnMissingBean
    DnsAdminClient dnsAdminClient(DnsProperties properties) {
        return new DnsAdminClient(properties.adminUrl(), properties.timeout());
    }
}
