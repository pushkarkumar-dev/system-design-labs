package dev.pushkar.crdt;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The same stories as in pkg/versions/versions_test.go of the Go code. */
class ShoppingListTest {

    private final ShoppingList ana = new ShoppingList("ana");
    private final ShoppingList ben = new ShoppingList("ben");

    private static void sync(ShoppingList a, ShoppingList b) {
        a.merge(b.message());
        b.merge(a.message());
    }

    private void bothHave(String... items) {
        assertThat(ana.items()).containsExactly(items);
        assertThat(ben.items()).containsExactly(items);
    }

    @Test
    void a_remove_reaches_the_other_phone() {
        ana.add("milk");
        sync(ana, ben);
        ana.remove("milk");
        sync(ana, ben);
        bothHave();
    }

    @Test
    void milk_can_come_back_next_week() {
        ana.add("milk");
        sync(ana, ben);
        ben.remove("milk");
        sync(ana, ben);
        ana.add("milk");
        sync(ana, ben);
        bothHave("milk");
    }

    @Test
    void an_add_that_the_remove_has_not_seen_stays() {
        ana.add("milk");
        sync(ana, ben);
        ana.remove("milk");
        ben.add("milk");
        sync(ana, ben);
        bothHave("milk");
    }

    @Test
    void an_old_message_brings_nothing_back() {
        ana.add("milk");
        var old = ana.message();
        ana.remove("milk");
        sync(ana, ben);
        ben.merge(old);
        ben.merge(old);
        bothHave();
    }

    @Test
    void a_phone_that_starts_again_with_its_old_name_is_noticed() {
        ana.add("milk");
        sync(ana, ben);
        var again = new ShoppingList("ana");
        again.add("eggs");
        ana.add("bread");
        sync(ana, ben);
        assertThatThrownBy(() -> again.merge(ben.message()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("needs a new name");
    }

    @Test
    void a_name_may_have_a_colon() {
        var odd = new ShoppingList("ana:s phone");
        odd.add("milk");
        ben.merge(odd.message());
        assertThat(ben.items()).containsExactly("milk");
        assertThat(ben.message().tags()).isEqualTo(Map.of("ana:s phone:1", "milk"));
    }
}
