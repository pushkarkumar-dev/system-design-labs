package dev.pushkar.rag;

import dev.langchain4j.rag.content.retriever.ContentRetriever;
import dev.langchain4j.rag.query.Query;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Start the Python server first, from labs/rag:  python -m uvicorn src.server:app --port 8000
 * Then, from labs/rag/java-integration:           mvn -q spring-boot:run
 */
@SpringBootApplication
public class RagDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(RagDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(RagClient client, ContentRetriever retriever, RagService rag) {
        return args -> {
            var handbook = Files.readString(Path.of("../data/handbook.txt")).strip();
            var added = client.ingest(List.of(handbook.split("\n\n")));
            System.out.println("The server holds " + added.passages() + " passages.");

            for (var question : List.of(
                    "What does E-47 mean?", "Can I bring my puppy?", "Do you have a swimming pool?")) {
                System.out.println("\n" + question);
                var found = retriever.retrieve(Query.from(question));
                for (var content : found) {
                    System.out.println("  found: " + content.textSegment().text());
                }
                try {
                    System.out.println("  answer: " + rag.answer(question));
                } catch (RuntimeException noModel) {
                    System.out.println("  answer: no language model is listening, see rag.llm-url");
                }
            }
        };
    }
}
