package dev.pushkar.wal;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.Base64;
import java.util.List;

/**
 * Thin HTTP client for the Rust WAL server: append, replay, health.
 *
 * <p>{@link RestClient} throws a {@link RestClientException} on any answer that
 * is not 2xx, so there is no status to check by hand.
 */
public class WalClient {

    private final RestClient http;

    public WalClient(String baseUrl) {
        this.http = RestClient.builder()
                .baseUrl(baseUrl)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Append raw bytes to the WAL. Returns when the record is on the disk.
     *
     * <p>When this throws, the record may be in the log or not: the answer can
     * get lost after the fsync. A retry can then store it twice, so put an id
     * of your own into the data and skip the ones you have seen on replay.
     *
     * @return the offset of this record
     */
    public long append(byte[] data) {
        var response = http.post()
                .uri("/append")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(data)
                .retrieve()
                .body(AppendResponse.class);

        if (response == null) throw new WalException("WAL server returned null on append");
        return response.offset();
    }

    /**
     * All records from {@code fromOffset} on, in order.
     * Use this after a restart to rebuild the state in memory.
     */
    public List<WalRecord> replay(long fromOffset) {
        var result = http.get()
                .uri("/replay?from={offset}", fromOffset)
                .retrieve()
                .body(new ParameterizedTypeReference<List<WalRecord>>() {});

        return result != null ? result : List.of();
    }

    public HealthStatus health() {
        return http.get()
                .uri("/health")
                .retrieve()
                .body(HealthStatus.class);
    }

    // ── What the server answers ─────────────────────────────────────────────

    record AppendResponse(long offset) {}

    /** A single WAL entry as returned by /replay. */
    public record WalRecord(long offset, String data) {
        /** Decode the base64 payload back to raw bytes. */
        public byte[] rawBytes() {
            return Base64.getDecoder().decode(data);
        }
        /** Convenience: decode as UTF-8 string. */
        public String asString() {
            return new String(rawBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    /** The server writes {@code next_offset}. Without the annotation Jackson misses the number and stops. */
    public record HealthStatus(String status, @JsonProperty("next_offset") long nextOffset) {
        public boolean isHealthy() { return "ok".equals(status); }
    }

    public static class WalException extends RuntimeException {
        public WalException(String msg)                  { super(msg); }
        public WalException(String msg, Throwable cause) { super(msg, cause); }
    }
}
