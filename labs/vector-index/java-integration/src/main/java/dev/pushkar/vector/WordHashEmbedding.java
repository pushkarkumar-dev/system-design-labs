package dev.pushkar.vector;

import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.Embedding;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.ai.embedding.EmbeddingResponse;

import java.util.ArrayList;
import java.util.List;

/**
 * Stands in for a real model, so that the demo needs no key and no download.
 *
 * <p>Each word adds 1 at the place its hash points to. So it finds texts with the
 * same words, not with the same meaning. Declare any other
 * {@link EmbeddingModel} bean and this one is not used.
 */
public class WordHashEmbedding implements EmbeddingModel {

    private static final int SIZE = 256;

    @Override
    public float[] embed(Document document) {
        return vector(document.getText());
    }

    @Override
    public EmbeddingResponse call(EmbeddingRequest request) {
        List<Embedding> vectors = new ArrayList<>();
        for (String text : request.getInstructions()) {
            vectors.add(new Embedding(vector(text), vectors.size()));
        }
        return new EmbeddingResponse(vectors);
    }

    private static float[] vector(String text) {
        float[] vector = new float[SIZE];
        for (String word : text.toLowerCase().split("\\W+")) {
            vector[Math.floorMod(word.hashCode(), SIZE)]++;
        }
        return vector;
    }
}
