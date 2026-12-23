package dev.pushkar.tokenizer;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.nio.file.Files;
import java.util.List;

/**
 * Tokenizes a few texts twice: on the Python server, and in this JVM with the
 * file of that server. The numbers have to be the same.
 *
 * <p>Start the server first, in labs/tokenizer:
 * <pre>
 *   python -m src.train data/sample.txt --vocab 400
 *   uvicorn src.server:app
 * </pre>
 * Then run this, in labs/tokenizer/java-integration:
 * <pre>
 *   mvn spring-boot:run
 * </pre>
 */
@SpringBootApplication
public class TokenizerDemoApplication {

    private static final List<String> TEXTS = List.of(
            "The dog. The dog!", "Is that your dog?", "don't log the catalog", "hi 🙂", "The dog. The dog!");

    public static void main(String[] args) {
        SpringApplication.run(TokenizerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(TokenizerService service, TokenizerClient client) {
        return args -> {
            System.out.println("server: " + service.health().getStatus()
                    + ", vocabulary " + client.health().vocabSize());

            var file = Files.createTempFile("tokenizer", ".json");
            Files.write(file, client.tokenizerJson());
            try (var local = new LocalTokenizer(file)) {
                for (var text : TEXTS) {
                    var tokens = service.tokenize(text).tokens();
                    var same = tokens.equals(local.encode(text)) ? "the same in Java" : "DIFFERENT IN JAVA";
                    var back = service.detokenize(tokens).equals(text) ? "comes back" : "IS LOST";
                    System.out.println("  " + text + " -> " + tokens + ", " + same + ", " + back);
                }
            } finally {
                Files.delete(file);
            }
            System.out.println("answers from the cache: " + service.cacheHits());
        };
    }
}
