package dev.pushkar.voice;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;

/** The caller of this lab does not speak: each word is a beep of its own pitch, as in sound.py. */
public final class Beeps {

    private static final int RATE = 16_000;
    private static final List<String> WORDS = List.of(
            "what", "when", "where", "does", "do", "is", "the", "a", "and", "on", "it", "you",
            "library", "open", "close", "friday", "saturday", "sunday", "today", "bus", "leave",
            "weather", "rain", "tomorrow", "book", "me", "table", "for", "two", "at", "seven",
            "stop", "thanks", "much", "how", "will", "time");

    private Beeps() {
    }

    public static byte[] say(String sentence) {
        var sound = new ByteArrayOutputStream();
        var words = sentence.toLowerCase().split(" ");
        for (int i = 0; i < words.length; i++) {
            int index = WORDS.indexOf(words[i]);
            if (index < 0) {
                throw new IllegalArgumentException("no beep for " + words[i]);
            }
            sound.writeBytes(beep(300 + 70 * index, 250));
            if (i < words.length - 1) {
                sound.writeBytes(silence(50));
            }
        }
        return sound.toByteArray();
    }

    public static byte[] silence(int ms) {
        return new byte[RATE * ms / 1000 * 2];
    }

    private static byte[] beep(int hertz, int ms) {
        var samples = ByteBuffer.allocate(RATE * ms / 1000 * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < RATE * ms / 1000; i++) {
            samples.putShort((short) Math.round(32767 * 0.3 * Math.sin(2 * Math.PI * hertz * i / RATE)));
        }
        return samples.array();
    }
}
