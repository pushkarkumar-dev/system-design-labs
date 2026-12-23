package dev.pushkar.cron;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.support.CronExpression;
import org.springframework.web.client.RestClient;

import java.time.ZonedDateTime;
import java.util.Map;

/** Sends a report to this lab's mailbox. */
public class ReportJob {

    private static final Logger log = LoggerFactory.getLogger(ReportJob.class);

    private final RestClient server;
    private final CronProperties props;

    public ReportJob(RestClient server, CronProperties props) {
        this.server = server;
        this.props = props;
    }

    /**
     * Without {@code @SchedulerLock}, every instance of this program sends the report.
     *
     * <p>With it, the first one gets the lock for this one run, and all others skip it.
     * That is less than version 2 of the lab: ShedLock does not write down what is done.
     * When the first one dies in the middle, nobody sends this report later.
     *
     * <p>And a program that sleeps longer than lockAtMostFor wakes up without the lock,
     * and does not know it. So the mail has a key, as in version 3.
     */
    @Scheduled(cron = "${cron.when}")
    @SchedulerLock(name = "java-report", lockAtMostFor = "15s", lockAtLeastFor = "5s")
    public void send() {
        var tick = tick(props.when(), ZonedDateTime.now()).toInstant();
        server.post()
                .uri("/mails")
                .header("Idempotency-Key", "java-report " + tick)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("Job", "java-report", "Tick", tick.toString(), "From", props.name()))
                .retrieve()
                .toBodilessEntity();
        log.info("{} sent the report for {}", props.name(), tick);
    }

    /**
     * The last moment of the last hour that fits the expression. Spring does not say for
     * which moment a run is. The time now is no good for a key: two programs never have
     * the same one.
     */
    static ZonedDateTime tick(String when, ZonedDateTime now) {
        var cron = CronExpression.parse(when);
        var tick = cron.next(now.minusHours(1));
        for (var next = tick; next != null && !next.isAfter(now); next = cron.next(next)) {
            tick = next;
        }
        return tick;
    }
}
