package dev.pushkar.embedding;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.embedding.EmbeddingResponse;

/**
 * A small index that belongs to one model. Every reply names the model that made its numbers,
 * and numbers of another model are refused: they would search without error and find the wrong text.
 */
public class EmbeddingClient {

    private final EmbeddingModel embeddings;
    private final String model; // the model this index is built with
    private final Map<String, float[]> vectors = new LinkedHashMap<>();

    public EmbeddingClient(EmbeddingModel embeddings, String model) {
        this.embeddings = embeddings;
        this.model = model;
    }

    public void add(String id, String text) {
        vectors.put(id, embed(text));
    }

    /** The ids of the k texts that are closest in meaning. */
    public List<String> search(String question, int k) {
        float[] asked = embed(question);
        return vectors.entrySet().stream()
                .sorted((a, b) -> Double.compare(cosine(b.getValue(), asked), cosine(a.getValue(), asked)))
                .limit(k)
                .map(Map.Entry::getKey)
                .toList();
    }

    private float[] embed(String text) {
        EmbeddingResponse reply = embeddings.embedForResponse(List.of(text));
        String made = reply.getMetadata().getModel();
        if (!model.equals(made)) {
            throw new IllegalStateException("this index holds numbers of " + model + ", not of " + made);
        }
        return reply.getResults().get(0).getOutput();
    }

    private static double cosine(float[] a, float[] b) {
        double sum = 0; // both have length 1, so the product is the cosine
        for (int i = 0; i < a.length; i++) {
            sum += a[i] * b[i];
        }
        return sum;
    }
}
