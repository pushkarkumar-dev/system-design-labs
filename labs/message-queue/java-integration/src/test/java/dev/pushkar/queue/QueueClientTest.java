package dev.pushkar.queue;

import dev.pushkar.queue.QueueClient.Message;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.io.IOException;
import java.util.ArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class QueueClientTest {

    private FakeServer server;
    private QueueClient client;

    @BeforeEach
    void start() throws IOException {
        server = new FakeServer();
        client = new QueueClient(server.url());
    }

    @AfterEach
    void stop() {
        server.close();
    }

    @Test
    void sends_a_message_with_its_group_and_key() {
        server.answer("POST /queues/orders/messages", 201, "{\"id\":\"77\"}");
        assertThat(client.send("orders", "pay 40", "ada", "order-7")).isEqualTo("77");
        assertThat(server.requests).singleElement().asString()
                .contains("\"body\":\"pay 40\"", "\"group\":\"ada\"", "\"key\":\"order-7\"");
    }

    @Test
    void reads_what_the_server_gives() {
        server.twoMessages();
        assertThat(client.receive("orders", 10, 3)).containsExactly(
                new Message("1", "order 1", "", "r1", 1),
                new Message("2", "order 2", "ada", "r2", 3));
    }

    @Test
    void a_delete_that_comes_too_late_is_false() {
        server.twoMessages();
        assertThat(client.delete("orders", "r1")).isTrue();
        assertThat(client.delete("orders", "r2")).isFalse();
    }

    @Test
    void a_queue_that_does_not_exist_is_an_error() {
        assertThatThrownBy(() -> client.send("nowhere", "x")).isInstanceOf(HttpClientErrorException.NotFound.class);
        assertThatThrownBy(() -> client.delete("nowhere", "x")).isInstanceOf(HttpClientErrorException.NotFound.class);
    }

    @Test
    void the_worker_deletes_after_the_work_and_only_what_is_done() {
        server.twoMessages();
        var worker = new QueueWorker(client, 3);
        var tried = new ArrayList<String>();
        var worked = worker.work("orders", message -> {
            tried.add(message.body());
            assertThat(server.requests).noneMatch(r -> r.startsWith("DELETE"));
            if (message.body().equals("order 1")) throw new IllegalStateException("failed");
        });
        assertThat(worked).isTrue();
        assertThat(tried).containsExactly("order 1", "order 2"); // one failure does not stop the next
        assertThat(server.requests).filteredOn(r -> r.startsWith("DELETE"))
                .singleElement().asString().contains("/r2");
    }

    @Test
    void a_broken_connection_sends_the_job_only_once() {
        server.answer("POST /queues/orders/messages", FakeServer.BREAK, "");
        assertThatThrownBy(() -> client.send("orders", "pay 40")).isInstanceOf(ResourceAccessException.class);
        assertThat(server.requests).hasSize(1);
    }
}
