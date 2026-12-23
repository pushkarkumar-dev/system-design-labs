package dev.pushkar.agent;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Both ways to use an agent, against a small server that gives fixed answers. The
 * answers of the Python server are copied from a real run.
 */
class AgentClientTest {

    private final List<String> requests = new ArrayList<>();
    private final List<Headers> headers = new ArrayList<>();
    private HttpServer server;
    private String url;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    /** Gives these answers one after the other, and keeps what was asked. */
    private void answer(String path, String... answers) {
        var next = List.of(answers).iterator();
        server.createContext(path, exchange -> {
            headers.add(exchange.getRequestHeaders());
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var body = next.next().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
    }

    @Test
    void the_client_understands_the_server_and_the_server_gets_the_limits() {
        answer("/run", """
                {"answer":null,"stopped":"the budget of 300 tokens is used up","version":"v3","model_calls":1,"tokens_sent":258}
                """);
        answer("/tools", """
                [{"name":"stock","description":"How many pieces of an item are in the storeroom",
                  "parameters":{"type":"object","properties":{"item":{"type":"string"}},"required":["item"]}}]
                """);

        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(AgentAutoConfiguration.class))
                .withPropertyValues("agent.base-url=" + url)
                .run(context -> {
                    var agent = context.getBean(AgentClient.class);

                    var answer = agent.run("How many weeks will the lamps last?", "v3", 10, 300);
                    assertThat(answer.text()).isEmpty();
                    assertThat(answer.stopped()).isEqualTo("the budget of 300 tokens is used up");
                    assertThat(answer.modelCalls()).isEqualTo(1);
                    assertThat(answer.tokensSent()).isEqualTo(258);
                    assertThat(requests.get(0)).contains("\"max_steps\":10", "\"max_tokens\":300");
                    // A question that asks for HTTP/2 arrives at uvicorn without its text.
                    assertThat(headers.get(0)).doesNotContainKey("Upgrade");

                    assertThat(agent.tools()).extracting(AgentClient.ToolInfo::name).containsExactly("stock");
                });
    }

    /** The shape of the two answers is the one of the OpenAI chat API. */
    @Test
    void spring_ai_calls_the_java_method_and_sends_its_result_back() {
        answer("/v1/chat/completions", """
                {"id":"1","object":"chat.completion","created":1,"model":"m","choices":[{"index":0,"finish_reason":"tool_calls",
                 "message":{"role":"assistant","content":null,"tool_calls":[{"id":"call_1","type":"function",
                  "function":{"name":"stock","arguments":"{\\"item\\":\\"lamp\\"}"}}]}}]}
                """, """
                {"id":"2","object":"chat.completion","created":2,"model":"m","choices":[{"index":0,"finish_reason":"stop",
                 "message":{"role":"assistant","content":"There are 120 lamps."}}]}
                """);
        var said = new ShopAssistant(ChatClient.builder(model())).ask("How many lamps are there?");

        assertThat(said).isEqualTo("There are 120 lamps.");
        assertThat(requests).hasSize(2);
        assertThat(requests.get(1)).contains("lamp: 120 in stock", "call_1");
    }

    /** This model never stops asking. Spring AI ends it, and the reason comes back as if it were the answer. */
    @Test
    void spring_ai_stops_a_model_that_never_stops_asking() {
        var again = """
                {"id":"1","object":"chat.completion","created":1,"model":"m","choices":[{"index":0,"finish_reason":"tool_calls",
                 "message":{"role":"assistant","content":null,"tool_calls":[{"id":"call_1","type":"function",
                  "function":{"name":"stock","arguments":"{\\"item\\":\\"lamp\\"}"}}]}}]}
                """;
        answer("/v1/chat/completions", Collections.nCopies(200, again).toArray(String[]::new));

        var said = new ShopAssistant(ChatClient.builder(model())).ask("How many lamps are there?");

        assertThat(said).startsWith("Tool call limit (40) exceeded for tool 'stock'");
        assertThat(requests).hasSize(41);   // the 41st answer asks once too often
    }

    private OpenAiChatModel model() {
        return OpenAiChatModel.builder()
                .options(OpenAiChatOptions.builder().baseUrl(url + "/v1").apiKey("none").model("m").build())
                .build();
    }
}
