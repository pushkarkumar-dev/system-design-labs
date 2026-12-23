package dev.pushkar.crdt;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * One phone with its copy of the shopping list. The rules are the same as in
 * {@code pkg/v3} of the Go code, so a Java phone and a Go phone can sync.
 *
 * <p>{@code synchronized}, because a Spring bean is used by many threads.
 */
public final class ShoppingList {

    /** One add: the name of the phone and a number that goes up. In JSON it is "ana:1". */
    record Tag(String phone, int n) {
        static Tag parse(String text) {
            int colon = text.lastIndexOf(':');
            return new Tag(text.substring(0, colon), Integer.parseInt(text.substring(colon + 1)));
        }

        @Override
        public String toString() {
            return phone + ":" + n;
        }
    }

    /** What one phone sends to another one: its whole copy. */
    public record Message(String phone, Map<String, String> tags, Map<String, Integer> seen) {
        private boolean saw(Tag tag) { return tag.n() <= seen.getOrDefault(tag.phone(), 0); }
        private boolean has(Tag tag) { return tags.containsKey(tag.toString()); }
    }

    private final String phone;
    private final Map<Tag, String> tags = new HashMap<>();      // the adds that are on the list now
    private final Map<String, Integer> seen = new HashMap<>();  // for every phone: its last add that got here

    /** Two phones must never have the same name, and a restarted one needs a new name. */
    public ShoppingList(String phone) {
        this.phone = phone;
    }

    public synchronized void add(String item) {
        remove(item);   // the new tag stands for the old ones
        int n = seen.merge(phone, 1, Integer::sum);
        tags.put(new Tag(phone, n), item);
    }

    public synchronized void remove(String item) {
        tags.values().removeIf(item::equals);
    }

    /**
     * Drops what the other phone has seen and removed, and takes over what is new here.
     *
     * @throws IllegalStateException when the other phone has seen adds of this one that this one
     *         has never made. Then two phones have the same name, or this is an old copy.
     */
    public synchronized void merge(Message other) {
        int mine = seen.getOrDefault(phone, 0);
        int theirs = other.seen().getOrDefault(phone, 0);
        if (theirs > mine) {
            throw new IllegalStateException(other.phone() + " has seen " + theirs + " adds of " + phone
                    + ", but there are only " + mine + " here: this phone needs a new name");
        }
        tags.keySet().removeIf(tag -> other.saw(tag) && !other.has(tag));
        other.tags().forEach((text, item) -> {
            Tag tag = Tag.parse(text);
            if (tag.n() > seen.getOrDefault(tag.phone(), 0)) tags.put(tag, item);
        });
        other.seen().forEach((name, n) -> seen.merge(name, n, Math::max));
    }

    public synchronized Message message() {
        var out = new TreeMap<String, String>();
        tags.forEach((tag, item) -> out.put(tag.toString(), item));
        return new Message(phone, out, new TreeMap<>(seen));
    }

    /** What stands on the list, in alphabetical order. */
    public synchronized List<String> items() {
        return tags.values().stream().distinct().sorted().toList();
    }
}
