package dev.pushkar.gc;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;

/** Starting the application runs the whole demo once. */
@SpringBootTest
class GcDemoApplicationTest {

    @Autowired
    GcStops stops;

    @Test
    void two_objects_that_only_have_each_other_are_deleted() {
        assertThat(Shop.aRingIsDeleted()).isTrue();
    }

    @Test
    void a_collection_shows_up_as_a_stop() throws InterruptedException {
        System.gc();
        waitUntil(() -> stops.soFar().stream().anyMatch(kind -> kind.cause().equals("System.gc()")));
    }

    /** The JVM reports a stop a moment after it is over. */
    private static void waitUntil(BooleanSupplier done) throws InterruptedException {
        for (int i = 0; i < 100 && !done.getAsBoolean(); i++) {
            Thread.sleep(50);
        }
        assertThat(done.getAsBoolean()).isTrue();
    }
}
