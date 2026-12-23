package dev.pushkar.voice;

/**
 * Something the assistant did. {@code type} is heard, say or stop. {@code at} is the time in
 * the sound of the call, in milliseconds. A "say" carries the sound of its sentence.
 */
public record VoiceEvent(String type, int at, String text, byte[] sound) {
}
