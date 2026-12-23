package dev.pushkar.search;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Articles that can be searched by their words.
 *
 * <p>The articles are in a map here, in a real application in a database. The server
 * answers a search with numbers and points, and the articles are looked up by number.
 */
public class SearchRepository {

    private final SearchClient client;
    private final int limit;
    private final Map<Integer, Article> articles = new ConcurrentHashMap<>();

    public SearchRepository(SearchClient client, SearchProperties props) {
        this.client = client;
        this.limit = props.limit();
    }

    public void saveAll(List<Article> added) {
        for (Article article : added) {
            articles.put(article.id(), article);
            client.index(article.id(), article.title() + " " + article.body());
        }
        client.commit();
    }

    public void delete(int id) {
        articles.remove(id);
        client.delete(id);
        client.commit();
    }

    /** Articles with every word of the query, the best one first. */
    public List<Found> search(String query) {
        return client.search(query, limit).stream()
                .filter(hit -> articles.containsKey(hit.docId()))
                .map(hit -> new Found(articles.get(hit.docId()), hit.score()))
                .toList();
    }

    public record Found(Article article, double score) {}
}
