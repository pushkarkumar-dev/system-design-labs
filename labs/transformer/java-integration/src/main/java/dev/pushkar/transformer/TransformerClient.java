package dev.pushkar.transformer;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatOptions;

/**
 * Asks the lab's model through Spring AI's {@link ChatClient}.
 *
 * <p>The Python server answers in the JSON format of the OpenAI API. So nothing
 * in this class says which model is behind the address: that is a setting,
 * {@code spring.ai.openai.base-url}.
 */
public class TransformerClient {

    private final ChatClient chat;

    public TransformerClient(ChatClient chat) {
        this.chat = chat;
    }

    /**
     * What the model writes after {@code text}, without {@code text} itself.
     *
     * @param maxTokens   how many tokens it writes: words or letters, it depends on the model
     * @param temperature 0 takes the likeliest token every time, 1 throws dice
     */
    public String complete(String text, int maxTokens, double temperature) {
        var options = OpenAiChatOptions.builder()
                .maxTokens(maxTokens)
                .temperature(temperature)
                .build();

        var answer = chat.prompt().user(text).options(options).call().content();
        if (answer == null) throw new IllegalStateException("the model server sent no text");
        return answer;
    }
}
