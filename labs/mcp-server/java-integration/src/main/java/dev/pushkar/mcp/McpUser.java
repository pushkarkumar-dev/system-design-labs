package dev.pushkar.mcp;

/** The human who is asked when a tool needs a yes. A web app would show a dialog. */
@FunctionalInterface
public interface McpUser {

    boolean agrees(String question);
}
