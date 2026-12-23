package dev.pushkar.mcp;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.util.Map;

/**
 * Talks to the server of this lab. In labs/mcp-server/java-integration:
 *
 *   mvn spring-boot:run                          starts v0 as a child
 *
 * Or start one of the others first, in labs/mcp-server:
 *
 *   python -m src.example_server --version v3
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--mcp.url=http://localhost:8080/mcp
 */
@SpringBootApplication
public class McpDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(McpDemoApplication.class, args);
    }

    /** This user is careful with old jobs, and it reads the question for that. */
    @Bean
    McpUser user() {
        return question -> {
            var yes = question.contains("test-run");
            System.out.println("  the server asks: " + question + " -> " + (yes ? "yes" : "no"));
            return yes;
        };
    }

    @Bean
    CommandLineRunner demo(McpClient cluster) {
        return args -> {
            System.out.println("the server offers:");
            cluster.tools().forEach(tool -> System.out.println("  " + tool.name() + ": " + tool.description()));

            System.out.println("jobs:\n  " + cluster.call("jobs", Map.of()).text().replace("\n", "\n  "));

            var heard = new StringBuilder();
            var checked = cluster.call("check_gpus", Map.of(), percent -> heard.append(percent).append("% "));
            System.out.println("check_gpus: " + heard + checked.text());

            for (var job : new String[] {"big-model", "test-run", "no-such-job"}) {
                System.out.println("stop_job " + job + ":");
                var answer = cluster.call("stop_job", Map.of("job", job));
                System.out.println("  " + (answer.failed() ? "failed: " : "") + answer.text());
            }

            System.out.println("cluster://rules: " + cluster.read("cluster://rules").lines().findFirst().orElse(""));
        };
    }
}
