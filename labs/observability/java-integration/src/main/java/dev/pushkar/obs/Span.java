package dev.pushkar.obs;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;

/** One piece of a trace, with the names that the Go server uses. {@code ownMs} is in its answers only. */
public record Span(
        @JsonFormat(shape = JsonFormat.Shape.STRING) Instant time,
        String service, int status, double ms, String customer,
        String trace, String span, String parent,
        @JsonProperty("own_ms") Double ownMs) {
}
