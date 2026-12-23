package dev.pushkar.agent;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

/**
 * Asks the agent of the lab, and, if there is a key for a model, Spring AI too.
 *
 * Start the Python server first, in labs/agent-framework:
 *   uvicorn src.server:app --port 8001
 *
 * Then run this, in labs/agent-framework/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class AgentDemoApplication {

    private static final String QUESTION = "How many weeks will the lamps last?";

    public static void main(String[] args) {
        SpringApplication.run(AgentDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(AgentClient agent, AgentProperties properties, ChatClient.Builder chat,
                           @Value("${spring.ai.openai.api-key}") String key) {
        return args -> {
            System.out.println("tools of the agent:");
            agent.tools().forEach(tool -> System.out.println("  " + tool.name() + ": " + tool.description()));

            var answer = agent.run(QUESTION, properties.version(), 10, 5000);
            System.out.println(QUESTION);
            System.out.printf("  the lab, %s: %s (%d calls of the model, %d tokens sent)%n",
                    answer.version(), answer.text().orElse(answer.stopped()), answer.modelCalls(), answer.tokensSent());

            var poor = agent.run(QUESTION, properties.version(), 10, 300);
            System.out.println("  with a budget of 300 tokens: " + poor.text().orElse(poor.stopped()));

            if (!key.equals("not-set")) {
                System.out.println("  Spring AI: " + new ShopAssistant(chat).ask(QUESTION));
            } else {
                System.out.println("  Spring AI: set OPENAI_API_KEY to ask a real model");
            }
        };
    }
}
