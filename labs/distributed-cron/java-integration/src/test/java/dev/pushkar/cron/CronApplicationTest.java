package dev.pushkar.cron;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.scheduling.support.CronExpression;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Starts the wiring of the application against a small server that answers like
 * this lab's server: 200, or 409 when somebody else has the lease.
 */
class CronApplicationTest {

    private final List<String> requests = new CopyOnWriteArrayList<>();
    private volatile boolean taken;
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            var body = new String(exchange.getRequestBody().readAllBytes(), UTF_8);
            requests.add(exchange.getRequestURI() + " " + body + " " + exchange.getRequestHeaders().getFirst("Idempotency-Key"));
            var lease = exchange.getRequestURI().getPath().startsWith("/leases/");
            exchange.sendResponseHeaders(lease && taken ? 409 : 200, -1);
            exchange.close();
        });
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(CronAutoConfiguration.class))
                .withPropertyValues(
                        "cron.url=http://127.0.0.1:" + server.getAddress().getPort(),
                        "cron.when=0 0 0 1 1 *"); // not now: the test calls the job itself
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void the_one_with_the_lock_sends_the_report_and_gives_the_lock_back() {
        app.run(context -> {
            context.getBean(ReportJob.class).send();

            assertThat(requests).hasSize(3);
            assertThat(requests.get(0)).startsWith("/leases/java-report?holder=").contains("&seconds=15.0");
            assertThat(requests.get(1)).startsWith("/mails ")
                    .contains("\"Job\":\"java-report\"", "\"From\":\"java-1\"")
                    .containsPattern(" java-report \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ$");
            // back, but the lock stays for the rest of the 5 seconds of lockAtLeastFor
            assertThat(requests.get(2)).startsWith(requests.get(0).substring(0, 60));
            var rest = Double.parseDouble(requests.get(2).replaceAll(".*&seconds=([0-9.]+).*", "$1"));
            assertThat(rest).isBetween(0.0, 5.0);
        });
    }

    @Test
    void all_others_do_nothing() {
        taken = true;
        app.run(context -> {
            context.getBean(ReportJob.class).send();
            assertThat(requests).hasSize(1);
        });
    }

    /** Two programs never wake up at the same moment, and still they need the same key. */
    @Test
    void the_key_says_which_report_it_is_and_not_what_time_it_is() {
        var nine = ZonedDateTime.parse("2026-05-04T09:00:00-07:00[America/Los_Angeles]");
        assertThat(ReportJob.tick("0 0 9 * * *", nine)).isEqualTo(nine);
        assertThat(ReportJob.tick("0 0 9 * * *", nine.plusSeconds(7))).isEqualTo(nine);
        assertThat(ReportJob.tick("0 0 9 * * *", nine.plusMinutes(59))).isEqualTo(nine);
        assertThat(ReportJob.tick("*/20 * * * * *", nine.plusSeconds(47))).isEqualTo(nine.plusSeconds(40));
    }

    /**
     * The same words mean something else in Spring. Here both day fields have to
     * be right, so this is Friday the 13th. In cron one of them is enough.
     */
    @Test
    void friday_the_13th() {
        var spring = CronExpression.parse("0 0 9 13 * FRI");
        assertThat(spring.next(LocalDateTime.of(2026, 1, 1, 0, 0)).toLocalDate())
                .isEqualTo(LocalDate.of(2026, 2, 13));
    }
}
