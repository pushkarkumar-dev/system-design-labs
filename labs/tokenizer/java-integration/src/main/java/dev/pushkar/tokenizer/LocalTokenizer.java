package dev.pushkar.tokenizer;

import ai.djl.huggingface.tokenizers.HuggingFaceTokenizer;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

/**
 * Tokenizes inside the JVM, with the {@code tokenizer.json} that the Python
 * training wrote. No trip over the network.
 *
 * <p>The file holds the vocabulary and the merge rules, so this gives the same
 * numbers as the Python server. It has to: the model only knows the numbers it
 * was trained with. After a new training, replace the file everywhere.
 */
public class LocalTokenizer implements AutoCloseable {

    private final HuggingFaceTokenizer tokenizer;

    public LocalTokenizer(Path tokenizerJson) throws IOException {
        this.tokenizer = HuggingFaceTokenizer.builder()
                .optTokenizerPath(tokenizerJson)
                .optAddSpecialTokens(false)
                .optTruncation(false)
                .build();
    }

    public List<Integer> encode(String text) {
        return Arrays.stream(tokenizer.encode(text).getIds()).mapToObj(id -> (int) id).toList();
    }

    public String decode(List<Integer> tokens) {
        return tokenizer.decode(tokens.stream().mapToLong(Integer::longValue).toArray());
    }

    /** The library behind it is Rust. Its memory is not freed by the garbage collector. */
    @Override
    public void close() {
        tokenizer.close();
    }
}
