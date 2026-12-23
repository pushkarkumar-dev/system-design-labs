package dev.pushkar.discovery;

import dev.pushkar.discovery.DiscoveryClient.Instance;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/** The list of a caller, with a client that never says anything. */
class ServiceListTest {

    private static final Instance ONE = new Instance("payment", "pay-1", "10.0.0.1:8080");
    private static final Instance TWO = new Instance("payment", "pay-2", "10.0.0.2:8080");

    private final ServiceList list = new ServiceList(mock(DiscoveryClient.class), "payment");

    @Test
    void one_after_the_other() {
        list.update(List.of(ONE, TWO));

        assertThat(Stream.generate(list::next).limit(4)).containsExactly(ONE, TWO, ONE, TWO);
    }

    @Test
    void a_server_that_is_off_the_list_gets_no_request() {
        list.update(List.of(ONE, TWO));
        list.update(List.of(TWO));

        assertThat(Stream.generate(list::next).limit(3)).containsOnly(TWO);
    }

    @Test
    void an_empty_list_does_not_replace_a_full_one() {
        list.update(List.of(ONE));
        list.update(List.of());

        assertThat(list.next()).isEqualTo(ONE);
    }

    @Test
    void nobody_is_there() {
        assertThatThrownBy(list::next).hasMessageContaining("no server has registered for payment");
    }
}
