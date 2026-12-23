package dev.pushkar.search;

/**
 * A text that can be searched.
 *
 * @param id the number of the row in the database. The index uses the same number,
 *           so nothing has to be translated between the two.
 */
public record Article(int id, String title, String body) {}
