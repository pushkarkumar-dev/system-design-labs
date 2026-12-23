package dev.pushkar.tsdb;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Runs for a few seconds, lets Micrometer send its metrics, and reads them back.
 *
 * Start the Rust server first, in labs/timeseries-db:
 *   cargo run --release
 *
 * Then run this, in labs/timeseries-db/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class TsdbDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TsdbDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(TsdbClient tsdb, TsdbProperties props, MeterRegistry metrics) {
        return args -> {
            long start = System.currentTimeMillis();
            for (int i = 0; i < 7; i++) {
                metrics.counter("orders", "country", "NO").increment(3);
                Thread.sleep(props.pushInterval().toMillis() / 2);
            }
            long end = System.currentTimeMillis();

            var names = tsdb.metrics();
            System.out.printf("%d metrics on the server%n", names.size());

            System.out.println("orders in Norway, step by step:");
            tsdb.query("orders.count{country=NO}", start, end).forEach(point -> System.out.printf("  %.0f%n", point.value()));

            System.out.println("the heap has several parts, each with its own metric:");
            names.stream().filter(name -> name.startsWith("jvm.memory.used{area=heap")).forEach(name -> {
                var bars = tsdb.chart(name, start, end, 60_000).bars();
                var last = bars.get(bars.size() - 1);
                System.out.printf("  %-52s %5.1f to %5.1f MB, %d points%n",
                        name, last.min() / 1e6, last.max() / 1e6, last.count());
            });
        };
    }
}
