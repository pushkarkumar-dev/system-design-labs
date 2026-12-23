package dev.pushkar.regex;

/**
 * A text that counts how often somebody reads one of its characters, and
 * refuses after too many. {@code java.util.regex} reads every character through
 * {@link #charAt}, so this is a way to stop a search from the inside.
 */
class CountedText implements CharSequence {

    static class TooManyReads extends RuntimeException {}

    private final String text;
    private final long maxReads;
    private long reads;

    CountedText(String text, long maxReads) {
        this.text = text;
        this.maxReads = maxReads;
    }

    long reads() {
        return reads;
    }

    @Override
    public char charAt(int index) {
        if (reads == maxReads) {
            throw new TooManyReads();
        }
        reads++;
        return text.charAt(index);
    }

    @Override
    public int length() {
        return text.length();
    }

    @Override
    public CharSequence subSequence(int start, int end) {
        return text.subSequence(start, end);
    }

    @Override
    public String toString() {
        return text;
    }
}
