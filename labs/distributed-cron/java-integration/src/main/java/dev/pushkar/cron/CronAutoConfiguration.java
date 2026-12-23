package dev.pushkar.cron;

import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.spring.annotation.EnableSchedulerLock;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.client.RestClient;

/** Spring Boot finds this class through META-INF/spring/…AutoConfiguration.imports. */
@AutoConfiguration
@EnableConfigurationProperties(CronProperties.class)
@EnableScheduling
@EnableSchedulerLock(defaultLockAtMostFor = "1m")
public class CronAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public LockProvider lockProvider(CronProperties props) {
        return new LeaseLockProvider(RestClient.create(props.url()));
    }

    @Bean
    public ReportJob reportJob(CronProperties props) {
        return new ReportJob(RestClient.create(props.url()), props);
    }
}
