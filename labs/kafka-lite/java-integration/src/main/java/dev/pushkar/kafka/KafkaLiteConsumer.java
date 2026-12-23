package dev.pushkar.kafka;

import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Reads a topic as one member of a group, like a {@code @KafkaListener}.
 *
 * <p>The order is: {@link #poll}, do the work, {@link #commit}. A crash before
 * the commit means that messages come a second time. The other way round,
 * a crash would lose them.
 *
 * <p>Only poll() sends a heartbeat. A batch that takes longer than 3 seconds
 * costs this member its partitions. The real client has a thread for that.
 */
public class KafkaLiteConsumer {

    private final RestClient http;
    private final String group;
    private final String topic;
    private final Map<Integer, Long> next = new HashMap<>(); // partition, next message
    private String memberId = "";

    public KafkaLiteConsumer(String baseUrl, String group, String topic) {
        this.http = RestClient.create(baseUrl);
        this.group = group;
        this.topic = topic;
    }

    /** Up to {@code max} new messages from each partition of this member. */
    public List<ConsumedMessage> poll(int max) {
        var mine = partitions();
        next.keySet().retainAll(mine);
        var out = new ArrayList<ConsumedMessage>();
        for (int partition : mine) {
            long from = next.computeIfAbsent(partition, this::savedPlace);
            for (var m : read(partition, from, max)) {
                out.add(new ConsumedMessage(partition, m.offset(), m.payload()));
                next.put(partition, m.offset() + 1);
            }
        }
        return out;
    }

    /**
     * Saves the place behind the last poll.
     *
     * @throws HttpClientErrorException.Conflict if somebody else reads one of
     *         these partitions now. The other member gets the messages again.
     */
    public void commit() {
        next.forEach((partition, offset) -> http.post()
                .uri("/groups/{group}/commit", group)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("memberId", memberId, "topic", topic, "partition", partition, "offset", offset))
                .retrieve()
                .toBodilessEntity());
    }

    /** Says "I am here" and asks what to read. Joins (again) if the group does not know us. */
    private List<Integer> partitions() {
        try {
            http.post().uri("/groups/{group}/heartbeat?memberId={id}", group, memberId)
                    .retrieve().toBodilessEntity();
        } catch (HttpClientErrorException.Conflict tooLate) {
            memberId = http.post().uri("/groups/{group}/join", group)
                    .contentType(MediaType.APPLICATION_JSON).body(Map.of("clientId", "java"))
                    .retrieve().body(Member.class).memberId();
            next.clear(); // go on at the saved places
        }
        return http.get().uri("/groups/{group}/assignment?memberId={id}", group, memberId)
                .retrieve().body(Assignment.class).partitions();
    }

    private long savedPlace(int partition) {
        return http.get()
                .uri("/groups/{group}/offset?topic={topic}&partition={partition}", group, topic, partition)
                .retrieve().body(Place.class).offset();
    }

    private List<Message> read(int partition, long from, int max) {
        return http.get()
                .uri("/consume?topic={topic}&partition={partition}&offset={from}&limit={max}",
                        topic, partition, from, max)
                .retrieve().body(Messages.class).messages();
    }

    public record ConsumedMessage(int partition, long offset, String payload) {}

    // What the server answers
    record Member(String memberId) {}
    record Assignment(List<Integer> partitions) {}
    record Place(long offset) {}
    record Messages(List<Message> messages) {}
    record Message(long offset, String payload) {}
}
