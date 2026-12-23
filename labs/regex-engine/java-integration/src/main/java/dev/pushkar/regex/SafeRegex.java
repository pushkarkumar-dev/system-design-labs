package dev.pushkar.regex;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

/**
 * A search with {@code java.util.regex} that always comes to an end.
 *
 * <p>Why not a time limit, with {@code Future.get(100, MILLISECONDS)}? It only
 * stops the waiting. The thread itself goes on with the search, because
 * {@code java.util.regex} never looks whether it was interrupted. In a pool of
 * two threads, two bad requests are enough, and then nobody gets an answer.
 *
 * <p>The other way out is an engine like v1 and v2 of the lab, for example
 * RE2/J. It needs no limit, and it can't do {@code (a)\1}.
 */
@Component
public class SafeRegex {

    /** Giving up is not a "no". The caller has to decide what it means. */
    public enum Answer { MATCH, NO_MATCH, GAVE_UP }

    private final long maxReads;

    public SafeRegex(@Value("${regex.max-reads}") long maxReads) {
        this.maxReads = maxReads;
    }

    public Answer find(Pattern pattern, String text) {
        try {
            boolean found = pattern.matcher(new CountedText(text, maxReads)).find();
            return found ? Answer.MATCH : Answer.NO_MATCH;
        } catch (CountedText.TooManyReads | StackOverflowError tooMuch) {
            // The second one: the search calls itself for every round of a
            // group like (a|b)*, so a long text can fill the whole stack.
            return Answer.GAVE_UP;
        }
    }
}
