package dev.pushkar.flags;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Answers "is it on for this user?" from a copy of all flags. The copy changes when the server says so. */
public class FlagClient {

    private record Change(String name, @JsonProperty("new") Flag flag) {}

    private final ObjectMapper json;
    private final RestClient calls;
    private final RestClient line;
    private volatile Map<String, Flag> copy;   // null: the server has not answered yet

    public FlagClient(String url, ObjectMapper json) {
        this.json = json;
        calls = RestClient.builder().baseUrl(url).requestFactory(new JdkClientHttpRequestFactory()).build();
        var patient = new SimpleClientHttpRequestFactory();
        patient.setReadTimeout(45_000);   // the server says something every 15 seconds, or the line is dead
        line = RestClient.builder().baseUrl(url).requestFactory(patient).build();
    }

    /** A flag that nobody knows is off. */
    public boolean on(String name, User user) {
        var flag = copy == null ? null : copy.get(name);
        return flag != null && flag.on(user);
    }

    /** Changes a part of a flag, for example {@code Map.of("on", false)}. The rest stays as it is. */
    public Flag edit(String name, String who, Map<String, ?> change) {
        return calls.patch().uri("/flags/{name}", name).headers(h -> h.setBasicAuth(who, "")).body(change).retrieve().body(Flag.class);
    }

    boolean ready() {
        return copy != null;
    }

    /** Takes messages until the line breaks. The first one has all flags, so nothing that we missed is lost. */
    void hear() {
        line.get().uri("/flags/stream").exchange((request, response) -> {
            if (!response.getStatusCode().is2xxSuccessful()) {
                throw new IOException("the server says " + response.getStatusCode());
            }
            var lines = new BufferedReader(new InputStreamReader(response.getBody(), StandardCharsets.UTF_8));
            var event = "";
            for (var text = lines.readLine(); text != null; text = lines.readLine()) {
                if (text.startsWith("event: ")) {
                    event = text.substring(7);
                } else if (text.startsWith("data: ")) {
                    take(event, text.substring(6));
                }
            }
            return null;
        });
    }

    private void take(String event, String data) throws IOException {
        if (event.equals("all")) {
            copy = Arrays.stream(json.readValue(data, Flag[].class)).collect(Collectors.toMap(Flag::name, Function.identity()));
        } else if (event.equals("change")) {
            var change = json.readValue(data, Change.class);
            var next = new HashMap<>(copy);
            next.compute(change.name(), (name, old) -> change.flag());   // null: it was deleted
            copy = next;
        }
    }
}
