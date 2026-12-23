package dev.pushkar.mcp;

import io.modelcontextprotocol.client.transport.ServerParameters;
import io.modelcontextprotocol.modern.McpSchema.ElicitResult;
import io.modelcontextprotocol.modern.client.McpSyncClient;
import io.modelcontextprotocol.modern.client.transport.HttpClientMcpTransport;
import io.modelcontextprotocol.modern.client.transport.McpClientTransport;
import io.modelcontextprotocol.modern.client.transport.McpHttpRequestCustomizer;
import io.modelcontextprotocol.modern.client.transport.StdioMcpClientTransport;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

import java.util.Map;

/** Gives every application with this module on its classpath an {@link McpClient}. */
@AutoConfiguration
@EnableConfigurationProperties(McpProperties.class)
public class McpAutoConfiguration {

    /** Spring closes it at the end, and with it the server, if that is our child. */
    @Bean
    @ConditionalOnMissingBean
    public McpClientTransport mcpTransport(McpProperties mcp) {
        if (mcp.url() == null) {
            var server = ServerParameters.builder(mcp.python())
                    .args("-m", "src.example_server")
                    .addEnvVar("PYTHONPATH", mcp.folder())
                    .build();
            return StdioMcpClientTransport.builder(server).start();
        }
        var http = HttpClientMcpTransport.builder(mcp.url());
        if (mcp.token() != null) {
            http.requestCustomizer(McpHttpRequestCustomizer.fromSync(
                    (request, headers, context) -> headers.set("Authorization", "Bearer " + mcp.token())));
        }
        return http.build();
    }

    /** As long as nobody can be asked, the answer to every question is no. */
    @Bean
    @ConditionalOnMissingBean
    public McpUser mcpUser() {
        return question -> false;
    }

    @Bean
    @ConditionalOnMissingBean
    public McpClient mcpClient(McpClientTransport transport, McpUser user) {
        McpSyncClient server = io.modelcontextprotocol.modern.client.McpClient.sync(transport)
                .formElicitation(form -> user.agrees(form.message())
                        ? ElicitResult.accept(Map.of())
                        : ElicitResult.decline())
                .build();
        return new McpClient(server);
    }
}
