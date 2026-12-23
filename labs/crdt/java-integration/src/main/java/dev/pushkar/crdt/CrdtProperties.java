package dev.pushkar.crdt;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.UUID;

/**
 * The settings under {@code crdt.*}.
 *
 * @param baseUrl where the Go server is
 * @param phone   the name of this phone. The list is only in memory, so every start is a new phone
 *                and gets a new name. Set it only if you also save the list.
 */
@ConfigurationProperties(prefix = "crdt")
public record CrdtProperties(String baseUrl, String phone) {
    public CrdtProperties {
        if (baseUrl == null || baseUrl.isBlank()) baseUrl = "http://localhost:8090";
        if (phone == null || phone.isBlank()) phone = "java-" + UUID.randomUUID();
    }
}
