package dev.pushkar.kafka;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class KafkaLiteConsumerTest {

    private FakeBroker broker;
    private KafkaLiteConsumer consumer;

    @BeforeEach
    void start() throws IOException {
        broker = new FakeBroker();
        consumer = new KafkaLiteConsumer(broker.url(), "mail", "orders");
    }

    @AfterEach
    void stop() {
        broker.close();
    }

    @Test
    void starts_at_the_saved_place_and_not_at_the_front() {
        broker.member("java-1", 100);
        broker.messages(100, "{\"offset\":100,\"payload\":\"a\"},{\"offset\":101,\"payload\":\"b\"}");
        broker.messages(102, "{\"offset\":102,\"payload\":\"c\"}");

        assertThat(consumer.poll(10)).extracting(m -> m.offset() + m.payload()).containsExactly("100a", "101b");
        assertThat(consumer.poll(10)).extracting(m -> m.offset() + m.payload()).containsExactly("102c");
    }

    @Test
    void what_was_not_saved_comes_again_for_the_next_reader() {
        broker.member("java-1", 100);
        broker.messages(100, "{\"offset\":100,\"payload\":\"a\"}");
        var before = consumer.poll(10); // and then this reader crashes

        var next = new KafkaLiteConsumer(broker.url(), "mail", "orders");
        assertThat(next.poll(10)).isEqualTo(before);
    }

    @Test
    void saves_the_number_of_the_next_message() {
        broker.member("java-1", 100);
        broker.messages(100, "{\"offset\":100,\"payload\":\"a\"},{\"offset\":101,\"payload\":\"b\"}");
        broker.answers.put("/groups/mail/commit", "{}");
        consumer.poll(10);
        assertThat(broker.requests).noneMatch(r -> r.startsWith("/groups/mail/commit"));

        consumer.commit();
        assertThat(broker.requests).last().asString()
                .startsWith("/groups/mail/commit")
                .contains("\"offset\":102", "\"memberId\":\"java-1\"", "\"partition\":0", "\"topic\":\"orders\"");
    }

    @Test
    void nothing_new_does_not_move_the_place() {
        broker.member("java-1", 7);
        broker.messages(7, "");
        assertThat(consumer.poll(10)).isEmpty();
        assertThat(consumer.poll(10)).isEmpty();
    }

    @Test
    void a_reader_that_was_thrown_out_joins_again_and_goes_on_at_the_saved_place() {
        broker.member("java-1", 100);
        broker.messages(100, "{\"offset\":100,\"payload\":\"a\"}");
        consumer.poll(10);

        broker.answers.remove("/groups/mail/heartbeat?memberId=java-1"); // silent for too long
        broker.member("java-2", 120); // another reader has done the work up to 120
        broker.messages(120, "{\"offset\":120,\"payload\":\"z\"}");
        assertThat(consumer.poll(10)).extracting(m -> m.offset()).containsExactly(120L);
    }

    @Test
    void a_place_that_was_not_saved_is_an_error_and_not_a_line_in_the_log() {
        broker.member("java-1", 100);
        broker.messages(100, "{\"offset\":100,\"payload\":\"a\"}");
        consumer.poll(10);
        assertThatThrownBy(consumer::commit).isInstanceOf(HttpClientErrorException.Conflict.class);
    }

    @Test
    void a_broken_connection_sends_a_message_only_once() {
        broker.answers.put("/produce", FakeBroker.BREAK);
        var producer = new KafkaLiteProducer(broker.url());
        assertThatThrownBy(() -> producer.send("orders", "a")).isInstanceOf(ResourceAccessException.class);
        assertThat(broker.requests).hasSize(1);
    }
}
