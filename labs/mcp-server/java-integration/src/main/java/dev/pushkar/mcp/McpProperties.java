package dev.pushkar.mcp;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Where the MCP server is.
 *
 * <pre>
 * mcp:
 *   url: http://localhost:8080/mcp   # v1, v2 or v3 of this lab, already running
 *   token: ...                       # if the server wants one
 * </pre>
 *
 * Without a url, the server is started as a child of this program (v0): the module of
 * the lab, with the folder that it lives in.
 */
@ConfigurationProperties(prefix = "mcp")
public record McpProperties(
        String url,
        String token,
        @DefaultValue("python3") String python,
        @DefaultValue("..") String folder
) {}
