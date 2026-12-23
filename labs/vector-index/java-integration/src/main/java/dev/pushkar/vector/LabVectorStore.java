package dev.pushkar.vector;

import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.Filter;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Spring AI's {@link VectorStore} on top of the lab's server.
 *
 * <p>The model turns a text into a vector, the server finds the closest
 * vectors. The texts themselves stay here, in memory.
 */
public class LabVectorStore implements VectorStore {

    private final VectorClient client;
    private final EmbeddingModel model;
    private final Map<String, Document> texts = new ConcurrentHashMap<>();

    public LabVectorStore(VectorClient client, EmbeddingModel model) {
        this.client = client;
        this.model = model;
    }

    @Override
    public void add(List<Document> documents) {
        for (Document document : documents) {
            client.add(document.getId(), model.embed(document));
            texts.put(document.getId(), document);
        }
    }

    @Override
    public List<Document> similaritySearch(SearchRequest request) {
        if (request.hasFilterExpression()) throw noFilters();
        return client.search(model.embed(request.getQuery()), request.getTopK()).stream()
                .filter(found -> found.score() >= request.getSimilarityThreshold())
                .filter(found -> texts.containsKey(found.id()))
                .map(found -> texts.get(found.id()).mutate().score(found.score()).build())
                .toList();
    }

    @Override
    public void delete(List<String> ids) {
        client.delete(ids);
        ids.forEach(texts::remove);
    }

    @Override
    public void delete(Filter.Expression filter) {
        throw noFilters();
    }

    /** The index only has vectors. A filter needs the other fields of a document too. */
    private static UnsupportedOperationException noFilters() {
        return new UnsupportedOperationException("the lab's index can't filter");
    }
}
