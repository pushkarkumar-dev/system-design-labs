package dev.pushkar.stream;

import dev.pushkar.stream.StreamProcessorClient.Event;
import dev.pushkar.stream.StreamProcessorClient.Result;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StreamProcessorClientTest {

    private static final String WINDOW = """
            {"start":"2026-01-01T12:00:00Z","end":"2026-01-01T12:01:00Z","key":"shop","count":3,"sum":70}""";
    private static final Instant NOON = Instant.parse("2026-01-01T12:00:00Z");

    /** Starts the application as Spring does, and finds a bean or a field that is missing. */
    @Test
    void sends_events_and_reads_the_sums() throws Exception {
        try (var server = new FakeServer()) {
            server.answers.put("PUT /streams/sales", "{\"sizeSeconds\":60,\"stepSeconds\":60,\"lagSeconds\":5}");
            server.answers.put("POST /streams/sales/events", "{\"ended\":[" + WINDOW + "],"
                    + "\"late\":[{\"time\":\"2026-01-01T12:00:30Z\",\"key\":\"shop\",\"value\":80}],"
                    + "\"watermark\":\"2026-01-01T12:01:05Z\"}");
            server.answers.put("GET /streams/sales/results", "{\"results\":[" + WINDOW + "]}");
            new ApplicationContextRunner()
                    .withConfiguration(AutoConfigurations.of(StreamAutoConfiguration.class))
                    .withPropertyValues("stream-processor.base-url=" + server.url())
                    .run(context -> {
                        var client = context.getBean(StreamProcessorClient.class);
                        client.start("sales", Duration.ofMinutes(1), Duration.ofMinutes(1), Duration.ofSeconds(5));
                        assertThat(server.requests.get(0))
                                .contains("\"sizeSeconds\":60", "\"stepSeconds\":60", "\"lagSeconds\":5");

                        var answer = client.add("sales", new Event(NOON.plusSeconds(70), "shop", 50));
                        assertThat(server.requests.get(1))
                                .contains("{\"time\":\"2026-01-01T12:01:10Z\",\"key\":\"shop\",\"value\":50}");
                        var window = new Result(NOON, NOON.plusSeconds(60), "shop", 3, 70);
                        assertThat(answer.ended()).containsExactly(window);
                        assertThat(answer.late()).containsExactly(new Event(NOON.plusSeconds(30), "shop", 80));
                        assertThat(answer.watermark()).isEqualTo(NOON.plusSeconds(65));
                        assertThat(client.results("sales")).containsExactly(window);
                    });
        }
    }

    @Test
    void a_stream_that_does_not_exist_is_an_error() throws Exception {
        try (var server = new FakeServer()) {
            var client = new StreamProcessorClient(server.url());
            assertThatThrownBy(() -> client.results("nowhere")).isInstanceOf(HttpClientErrorException.NotFound.class);
        }
    }

    @Test
    void a_broken_connection_sends_a_sale_only_once() throws Exception {
        try (var server = new FakeServer()) {
            server.answers.put("POST /streams/sales/events", FakeServer.BREAK);
            var client = new StreamProcessorClient(server.url());
            assertThatThrownBy(() -> client.add("sales", new Event(NOON, "shop", 10)))
                    .isInstanceOf(ResourceAccessException.class);
            assertThat(server.requests).hasSize(1);
        }
    }
}
