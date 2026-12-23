package dev.pushkar.clocks;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * The other machine: the Go server of this lab. It answers every message.
 */
@Component
public class GoMachine {

    private final RestClient http;

    public GoMachine(@Value("${clocks.go-server}") String baseUrl) {
        this.http = RestClient.create(baseUrl);
    }

    /**
     * Sends a message and returns the answer.
     *
     * @throws org.springframework.web.client.HttpClientErrorException.Conflict when the clock here
     *         is more than a minute ahead of the clock there
     */
    public Machine.Message send(Machine.Message message) {
        return http.post()
                .uri("/message")
                .contentType(MediaType.APPLICATION_JSON)
                .body(message)
                .retrieve()
                .body(Machine.Message.class);
    }
}
