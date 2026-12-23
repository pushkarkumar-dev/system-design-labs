package com.labs.comfy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.HttpClientErrorException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The client against a small server that gives the answers of the Python server, copied from a real run. */
class ComfyClientTest {

    private static final String DONE = """
            {"id-1": {"outputs": {"9": {"images": [{"filename": "cat_c8ac3b93.png", "subfolder": "", "type": "output"}]}},
                      "status": {"status_str": "success", "completed": true,
                                 "messages": [["execution_cached", {"nodes": ["4", "5", "6", "7"]}]]}}}""";
    private static final String FAILED = """
            {"id-1": {"outputs": {},
                      "status": {"status_str": "error", "completed": false,
                                 "messages": [["execution_error", {"exception_type": "OutOfMemory",
                                                                   "exception_message": "5135 MB, the GPU has 4000 MB"}]]}}}""";

    private final Queue<String> answers = new ArrayDeque<>();
    private final List<String> requests = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private int status = 200;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            var body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var upgrade = exchange.getRequestHeaders().getFirst("Upgrade");
            requests.add(exchange.getRequestMethod() + " " + exchange.getRequestURI() + " " + body
                    + (upgrade == null ? "" : " UPGRADE " + upgrade));
            var answer = answers.remove().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, answer.length);
            try (var out = exchange.getResponseBody()) {
                out.write(answer);
            }
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    /** Starts the application, so a missing bean is found too. */
    private void withClient(String timeout, ClientTest test) {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(ComfyAutoConfiguration.class, JacksonAutoConfiguration.class))
                .withPropertyValues("comfy.base-url=http://127.0.0.1:" + server.getAddress().getPort(),
                        "comfy.pause=1ms", "comfy.timeout=" + timeout)
                .run(context -> test.run(context.getBean(ComfyClient.class)));
    }

    private interface ClientTest {
        void run(ComfyClient client) throws Exception;
    }

    /** uvicorn answers a request that asks for HTTP/2 without its body: "422, field required". */
    @Test
    void the_workflow_goes_out_under_the_name_prompt_and_without_http_2() {
        answers.add("{\"prompt_id\": \"id-1\", \"node_errors\": {}}");
        withClient("5s", client -> {
            var workflow = new ObjectMapper().readTree("{\"4\": {\"class_type\": \"EmptyLatentImage\"}}");
            assertThat(client.submit(workflow)).isEqualTo("id-1");
            assertThat(requests).containsExactly(
                    "POST /prompt {\"prompt\":{\"4\":{\"class_type\":\"EmptyLatentImage\"}}}");
        });
    }

    @Test
    void it_asks_until_the_workflow_is_done() {
        answers.addAll(List.of("{}", "{}", DONE));
        withClient("5s", client -> {
            var done = client.waitFor("id-1");
            assertThat(requests).hasSize(3);
            assertThat(done.fromCache()).isEqualTo(4);
            assertThat(done.images()).containsExactly(new Finished.Image("cat_c8ac3b93.png", "", "output"));

            answers.add("the bytes");
            assertThat(client.picture(done.images().get(0))).asString().isEqualTo("the bytes");
            assertThat(requests.get(3)).startsWith("GET /view?filename=cat_c8ac3b93.png&subfolder=&type=output");
        });
    }

    @Test
    void a_workflow_that_failed_is_an_exception() {
        answers.add(FAILED);
        withClient("5s", client -> assertThatThrownBy(() -> client.waitFor("id-1"))
                .hasMessage("the workflow failed: 5135 MB, the GPU has 4000 MB"));
    }

    @Test
    void a_workflow_with_a_mistake_is_refused() {
        status = 400;
        answers.add("{\"error\": {\"message\": \"node 8: there is no Upscale\"}, \"node_errors\": {}}");
        withClient("5s", client -> assertThatThrownBy(() -> client.submit(new ObjectMapper().createObjectNode()))
                .isInstanceOf(HttpClientErrorException.BadRequest.class)
                .hasMessageContaining("there is no Upscale"));
    }

    @Test
    void it_does_not_wait_forever() {
        for (int i = 0; i < 10_000; i++) {
            answers.add("{}");
        }
        withClient("50ms", client -> assertThatThrownBy(() -> client.waitFor("id-1"))
                .hasMessageStartingWith("not done after PT0.05S"));
    }
}
