package dev.pushkar.mcp;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** The client against a small server that gives fixed answers, copied from a real run of v3. */
class McpClientTest {

    /** Over HTTP the client asks for the list first, because some arguments belong into the headers. */
    private static final String TOOLS = """
            {"jsonrpc":"2.0","id":%s,"result":{"resultType":"complete","ttlMs":3600000,"cacheScope":"public","tools":[
             {"name":"jobs","description":"Lists the jobs that are running","inputSchema":{"type":"object","additionalProperties":false}},
             {"name":"stop_job","description":"Stops a job. What it has computed is lost.","inputSchema":{"type":"object",
              "properties":{"job":{"type":"string"}},"required":["job"]}}]}}
            """;
    private static final String QUESTION = """
            {"jsonrpc":"2.0","id":%s,"result":{"resultType":"input_required","inputRequests":{"sure":{"method":"elicitation/create",
             "params":{"mode":"form","message":"Stop big-model, run 7? 214 hours of work are lost.",
              "requestedSchema":{"type":"object","properties":{}}}}},"requestState":"a-seal"}}
            """;
    private static final String RESULT = """
            {"jsonrpc":"2.0","id":%s,"result":{"resultType":"complete","content":[{"type":"text","text":"big-model goes on, the user said no"}],"isError":false}}
            """;
    private static final String WRONG_CALL = """
            {"jsonrpc":"2.0","id":%s,"result":{"resultType":"complete","content":[{"type":"text","text":"no job 'x', there are: big-model, test-run"}],"isError":true}}
            """;

    private final List<String> requests = new ArrayList<>();
    private final List<Headers> headers = new ArrayList<>();
    private Iterator<String> answers;
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/mcp", exchange -> {
            var request = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var list = request.contains("\"tools/list\"");
            if (!list) {
                requests.add(request);
                headers.add(exchange.getRequestHeaders());
            }
            // An answer carries the number of its request.
            var id = request.replaceAll("(?s).*\"id\"\\s*:\\s*(\"[^\"]*\"|\\d+).*", "$1");
            var body = (list ? TOOLS : answers.next()).formatted(id).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(McpAutoConfiguration.class))
                .withPropertyValues("mcp.url=http://127.0.0.1:" + server.getAddress().getPort() + "/mcp", "mcp.token=made-up");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void a_question_goes_to_the_user_and_the_whole_call_is_sent_again() {
        answers = List.of(QUESTION, RESULT).iterator();
        var asked = new ArrayList<String>();

        app.withBean(McpUser.class, () -> question -> !asked.add(question)).run(context -> {
            var answer = context.getBean(McpClient.class).call("stop_job", Map.of("job", "big-model"));

            assertThat(answer).isEqualTo(new McpClient.Answer("big-model goes on, the user said no", false));
            assertThat(asked).containsExactly("Stop big-model, run 7? 214 hours of work are lost.");
            assertThat(requests).hasSize(2);
            assertThat(requests.get(1)).contains("\"job\":\"big-model\"", "\"requestState\":\"a-seal\"", "\"action\":\"decline\"");
        });
    }

    @Test
    void the_headers_carry_the_token_and_repeat_the_message() {
        answers = List.of(RESULT).iterator();

        app.run(context -> {
            context.getBean(McpClient.class).call("jobs", Map.of());

            assertThat(headers.get(0).getFirst("Authorization")).isEqualTo("Bearer made-up");
            assertThat(headers.get(0).getFirst("MCP-Protocol-Version")).isEqualTo("2026-07-28");
            assertThat(headers.get(0).getFirst("Mcp-Method")).isEqualTo("tools/call");
            assertThat(headers.get(0).getFirst("Mcp-Name")).isEqualTo("jobs");
        });
    }

    @Test
    void a_failed_call_is_an_answer_for_the_model_and_not_an_exception() {
        answers = List.of(WRONG_CALL).iterator();

        app.run(context -> {
            var answer = context.getBean(McpClient.class).call("stop_job", Map.of("job", "x"));

            assertThat(answer.failed()).isTrue();
            assertThat(answer.text()).contains("there are: big-model, test-run");
        });
    }
}
