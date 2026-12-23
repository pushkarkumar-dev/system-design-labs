package dev.pushkar.httpserver;

import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

/**
 * The shopping list, from Java.
 *
 * An answer with 4xx or 5xx needs no check here: retrieve() makes an exception
 * out of it, a RestClientResponseException with the status and the text.
 */
public class ShopClient {

    private final RestClient http;

    public ShopClient(RestClient http) {
        this.http = http;
    }

    public record Item(String name, int count) {}

    /** A text is there completely before it leaves. So Spring sends its Content-Length. */
    public String add(String item) {
        return http.post().uri("/add")
                .contentType(MediaType.TEXT_PLAIN)
                .body(item)
                .retrieve().body(String.class);
    }

    /**
     * JSON is written while it is on its way, and nobody knows its length when the
     * headers leave. So Spring sends it in chunks. v1 and v2 of the server cannot
     * read them: they put an empty line on the list, and say 200.
     */
    public String add(Item item) {
        return http.post().uri("/add")
                .contentType(MediaType.APPLICATION_JSON)
                .body(item)
                .retrieve().body(String.class);
    }

    public String list() {
        return http.get().uri("/list").retrieve().body(String.class);
    }

    public String picture(int number) {
        return http.get().uri("/picture/{number}", number).retrieve().body(String.class);
    }
}
