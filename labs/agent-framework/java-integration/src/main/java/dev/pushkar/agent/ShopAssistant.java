package dev.pushkar.agent;

import org.springframework.ai.chat.client.ChatClient;

/**
 * The same agent with Spring AI. There is no loop to see here: while the model
 * asks for tools, Spring AI calls them and sends everything again.
 *
 * <p>It ends a model that calls one tool more than 40 times, or all tools more than 150
 * times ({@code spring.ai.tools.limits}). No exception comes: the reason is the answer.
 * What it does not do for you: no limit for the tokens, and the tools run in this program,
 * one after the other, like in v1 of the lab.
 */
public class ShopAssistant {

    private final ChatClient chat;

    public ShopAssistant(ChatClient.Builder builder) {
        this.chat = builder
                .defaultSystem("You help in a shop. Use the tools for numbers.")
                .defaultTools(new ShopTools())
                .build();
    }

    public String ask(String question) {
        return chat.prompt().user(question).call().content();
    }
}
