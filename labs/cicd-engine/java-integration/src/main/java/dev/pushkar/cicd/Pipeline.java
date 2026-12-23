package dev.pushkar.cicd;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Map;

/** What we send, with the names that the Go runner uses. The needs of the steps make it a graph. */
public record Pipeline(String name, List<Step> steps) {

    /**
     * One command for sh. It runs in a folder of its own and sees its files, its env and, in
     * {@code needs/<name>}, what the steps that it needs have printed.
     *
     * @param timeoutMs 0 means no limit
     */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record Step(String name, String command, Map<String, String> files, Map<String, String> env,
                       List<String> needs, @JsonProperty("timeout_ms") int timeoutMs) {

        public Step(String name, String command, Map<String, String> files, String... needs) {
            this(name, command, files, Map.of(), List.of(needs), 0);
        }
    }
}
