package dev.pushkar.gc;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * The lab from the side of the JVM. Run it with different collectors:
 *
 * <pre>
 *   mvn spring-boot:run
 *   mvn spring-boot:run -Ddemo.collector=-XX:+UseSerialGC
 *   mvn spring-boot:run -Ddemo.collector=-XX:+UseZGC
 * </pre>
 *
 * <ul>
 *   <li>v0 stops the program and looks at everything. In the JVM that is a
 *       full collection.
 *   <li>v1 looks at the young objects most of the time. Serial, Parallel and
 *       G1 all do that.
 *   <li>v2 cuts the work into steps. G1, Shenandoah and ZGC go further: they
 *       mark in threads of their own while the program runs. They need a
 *       barrier for the same reason as v2.
 * </ul>
 */
@SpringBootApplication
public class GcDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(GcDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(GcStops stops) {
        return args -> {
            System.out.println("collectors:        " + GcStops.collectors());
            System.out.println("parts of the heap: " + GcStops.partsOfTheHeap());

            var shop = new Shop(100_000);
            shop.serve(1_000_000);
            System.out.println("two objects that only have each other are deleted: " + Shop.aRingIsDeleted());

            Thread.sleep(200); // the JVM reports a stop a moment later
            System.out.println("stops so far, with " + shop.objects() + " objects that stay:");
            for (var kind : stops.soFar()) {
                System.out.printf("  %-18s %-28s %3d, the longest %.1f ms%n",
                        kind.action(), kind.cause(), kind.count(), kind.longestMs());
            }
        };
    }
}
