package com.labs.comfy;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.MissingNode;

import java.util.List;
import java.util.Map;

/** What the server says about a workflow that is done. The names of the fields are ComfyUI's. */
public record Finished(Map<String, NodeOutput> outputs, Status status) {

    /** Only nodes that save pictures have images. */
    public record NodeOutput(List<Image> images) {}

    public record Image(String filename, String subfolder, String type) {}

    public record Status(@JsonProperty("status_str") String text, boolean completed, List<JsonNode> messages) {}

    public List<Image> images() {
        return outputs.values().stream()
                .filter(output -> output.images() != null)
                .flatMap(output -> output.images().stream())
                .toList();
    }

    /** How many nodes did not have to run again. */
    public int fromCache() {
        return message("execution_cached").path("nodes").size();
    }

    Finished orThrow() {
        if (!status.completed()) {
            var why = message("execution_error").path("exception_message").asText();
            throw new IllegalStateException("the workflow failed: " + why);
        }
        return this;
    }

    /** A message is a pair: its name and its content. */
    private JsonNode message(String name) {
        return status.messages().stream()
                .filter(message -> name.equals(message.path(0).asText()))
                .map(message -> message.path(1))
                .findFirst().orElse(MissingNode.getInstance());
    }
}
