package dev.pushkar.flags;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.List;
import java.util.Locale;

/** A flag with its rules, and the same decision as {@code For} in Go. The test compares the seats of 1,000 users. */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record Flag(String name, boolean on, List<Rule> rules, String note) {

    /** Has one condition: these users, a mail domain, or the seats below a percentage. */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record Rule(List<String> users, String domain, Integer percent, boolean on) {

        /** Go leaves out a percentage of 0, and Jackson does not read a missing number into an int. */
        public Rule {
            if (percent == null) percent = 0;
        }

        public static Rule percent(int percent) {
            return new Rule(null, null, percent, true);
        }

        boolean fits(String flag, User user) {
            if (users != null && !users.isEmpty()) {
                return users.contains(user.id());
            }
            if (domain != null && !domain.isEmpty()) {
                var at = user.email().lastIndexOf('@');
                return at >= 0 && user.email().substring(at + 1).toLowerCase(Locale.ROOT).equals(domain.toLowerCase(Locale.ROOT));
            }
            return !user.id().isEmpty() && seat(user.id(), flag) < percent;   // unknown visitors would share one seat
        }
    }

    /** The first rule that fits decides. */
    public boolean on(User user) {
        for (var rule : rules == null ? List.<Rule>of() : rules) {
            if (rule.fits(name, user)) {
                return rule.on();
            }
        }
        return on;
    }

    /** The place of a user in the line for one flag, from 0 to 99: the same number as in Go. */
    public static int seat(String user, String flag) {
        try {
            var hash = MessageDigest.getInstance("SHA-256").digest((user + ":" + flag).getBytes(StandardCharsets.UTF_8));
            return (int) Long.remainderUnsigned(ByteBuffer.wrap(hash).getLong(), 100);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);   // every Java has SHA-256
        }
    }
}
