package dev.pushkar.flags;

/** The person who asks. Without an ID, it is a visitor whom we do not know. */
public record User(String id, String email) {

    public static final User UNKNOWN = new User("", "");
}
