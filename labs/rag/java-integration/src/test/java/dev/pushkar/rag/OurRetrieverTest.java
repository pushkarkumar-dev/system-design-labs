package dev.pushkar.rag;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.response.ChatResponse;
import dev.langchain4j.rag.content.ContentMetadata;
import dev.langchain4j.rag.query.Query;
import dev.langchain4j.service.AiServices;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.ResourceAccessException;

/** A small HTTP server plays the Python server, a few lines of Java play the language model. */
class OurRetrieverTest {

    private static final String ONE = """
            {"version": "v3", "passages": [{"document": 7, "text": "Dogs are welcome.", "score": 2.5}]}""";
    private static final String NONE = """
            {"version": "v3", "passages": []}""";

    /** A model that writes down what it was asked. */
    private static final class Model implements ChatModel {
        final List<ChatRequest> asked = new ArrayList<>();

        @Override
        public ChatResponse doChat(ChatRequest request) {
            asked.add(request);
            return ChatResponse.builder().aiMessage(AiMessage.from("Yes [1].")).build();
        }

        String question() {
            var messages = asked.get(0).messages();
            return ((UserMessage) messages.get(messages.size() - 1)).singleText();
        }
    }

    interface Assistant {
        String answer(String question);
    }

    private final Model model = new Model();
    private final List<String> requests = new ArrayList<>();
    private String reply = ONE;
    private HttpServer server;
    private OurRetriever retriever;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/search", exchange -> {
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            var bytes = reply.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        var url = "http://127.0.0.1:" + server.getAddress().getPort();
        retriever = new OurRetriever(new RagClient(url), "v3", 3);
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void thePassagesArriveWithTheirDocumentAndScore() {
        var found = retriever.retrieve(Query.from("Can I bring my puppy?"));

        assertThat(found).hasSize(1);
        assertThat(found.get(0).textSegment().text()).isEqualTo("Dogs are welcome.");
        assertThat(found.get(0).textSegment().metadata().getInteger("document")).isEqualTo(7);
        assertThat(found.get(0).metadata().get(ContentMetadata.SCORE)).isEqualTo(2.5);
        assertThat(requests.get(0)).contains("\"version\":\"v3\"", "\"top_k\":3");
    }

    @Test
    void thePassagesGoToTheModelWithNumbers() {
        var answer = new RagService(retriever, model).answer("Can I bring my puppy?");

        assertThat(answer).isEqualTo("Yes [1].");
        assertThat(model.question()).isEqualTo("[1] Dogs are welcome.\n\nQuestion: Can I bring my puppy?");
    }

    @Test
    void withNothingFoundTheModelIsNotAsked() {
        reply = NONE;

        var answer = new RagService(retriever, model).answer("Do you have a swimming pool?");

        assertThat(answer).isEqualTo(RagService.NOTHING);
        assertThat(model.asked).isEmpty();
    }

    /** Why RagService does not use AiServices: with nothing found, the bare question goes out. */
    @Test
    void aiServicesAsksTheModelAnyway() {
        reply = NONE;
        var assistant = AiServices.builder(Assistant.class)
                .chatModel(model)
                .contentRetriever(retriever)
                .build();

        assistant.answer("Do you have a swimming pool?");

        assertThat(model.question()).isEqualTo("Do you have a swimming pool?");
    }

    @Test
    void aServerThatIsDownIsAnErrorAndNotAnEmptyAnswer() {
        server.stop(0);

        assertThatThrownBy(() -> retriever.retrieve(Query.from("Can I bring my puppy?")))
                .isInstanceOf(ResourceAccessException.class);
    }
}
