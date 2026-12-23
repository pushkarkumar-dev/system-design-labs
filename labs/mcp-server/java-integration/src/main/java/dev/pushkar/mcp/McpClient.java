package dev.pushkar.mcp;

import io.modelcontextprotocol.modern.McpSchema.TextContent;
import io.modelcontextprotocol.modern.McpSchema.TextResourceContents;
import io.modelcontextprotocol.modern.McpSchema.Tool;
import io.modelcontextprotocol.modern.client.McpSyncClient;

import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Collectors;

/**
 * What a service needs from an MCP server, in four methods. The SDK does the rest: the
 * numbers of the messages, the headers, and the second call after a question.
 */
public class McpClient {

    private final McpSyncClient server;

    public McpClient(McpSyncClient server) {
        this.server = server;
    }

    public List<Tool> tools() {
        return server.listTools().list().tools();
    }

    public Answer call(String tool, Map<String, Object> arguments) {
        return call(tool, arguments, percent -> {});
    }

    /** Calls a tool and hears how far it is, if the server says so. */
    public Answer call(String tool, Map<String, Object> arguments, Consumer<Integer> percent) {
        var result = server.tool(tool)
                .arguments(arguments)
                .progress(news -> percent.accept((int) (100 * news.progress() / news.total())))
                .call();
        var text = result.content().stream()
                .filter(TextContent.class::isInstance)
                .map(part -> ((TextContent) part).text())
                .collect(Collectors.joining("\n"));
        return new Answer(text, Boolean.TRUE.equals(result.isError()));
    }

    public String read(String uri) {
        return server.resource(uri).read().contents().stream()
                .filter(TextResourceContents.class::isInstance)
                .map(part -> ((TextResourceContents) part).text())
                .collect(Collectors.joining());
    }

    /** What the model reads. {@code failed}: the text says what was wrong with the call. */
    public record Answer(String text, boolean failed) {}
}
