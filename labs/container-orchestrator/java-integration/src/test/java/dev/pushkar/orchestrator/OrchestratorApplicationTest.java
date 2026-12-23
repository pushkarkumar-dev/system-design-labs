package dev.pushkar.orchestrator;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Starts the wiring of the application against a small server that gives the
 * answers of this lab's server, copied from a real run.
 */
class OrchestratorApplicationTest {

    private static final String DEPLOYMENTS = "/apis/apps/v1/namespaces/default/deployments";
    private static final String PODS = "/api/v1/namespaces/default/pods";
    private static final String DEPLOYMENT = """
            {"apiVersion":"apps/v1","kind":"Deployment","metadata":{"labels":{"app":"shop"},"name":"shop","namespace":"default"},\
            "spec":{"replicas":3,"selector":{"matchLabels":{"app":"shop"}},"strategy":{"rollingUpdate":{"maxSurge":1,"maxUnavailable":1},"type":"RollingUpdate"},\
            "template":{"metadata":{"labels":{"app":"shop"}},"spec":{"containers":[{"image":"shop:1","name":"shop"}]}}},\
            "status":{"readyReplicas":0,"replicas":0,"updatedReplicas":0}}""";

    private record Answer(int status, String json) {}

    private final Map<String, Answer> answers = new ConcurrentHashMap<>();
    private final List<String> requests = new CopyOnWriteArrayList<>();
    private HttpServer server;
    private ApplicationContextRunner app;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            var request = exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath();
            requests.add(request + " " + new String(exchange.getRequestBody().readAllBytes(), UTF_8));
            var answer = answers.getOrDefault(request, new Answer(404, "{}"));
            var body = answer.json().getBytes(UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(answer.status(), body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
        app = new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(OrchestratorAutoConfiguration.class))
                .withPropertyValues("orchestrator.url=http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void a_new_deployment_is_created_and_an_old_one_is_changed() {
        app.run(context -> {
            var orchestrator = context.getBean(OrchestratorClient.class);

            answers.put("POST " + DEPLOYMENTS, new Answer(201, DEPLOYMENT));
            orchestrator.want("shop", "shop:1", 3);
            assertThat(requests).hasSize(1);
            assertThat(requests.get(0)).startsWith("POST " + DEPLOYMENTS + " ").contains(
                    "\"replicas\":3", "\"maxSurge\":1", "\"maxUnavailable\":1",
                    "\"matchLabels\":{\"app\":\"shop\"}", "\"image\":\"shop:1\"");

            answers.put("POST " + DEPLOYMENTS, new Answer(409, """
                    {"apiVersion":"v1","code":409,"kind":"Status","message":"shop exists already",\
                    "reason":"AlreadyExists","status":"Failure"}"""));
            answers.put("GET " + DEPLOYMENTS + "/shop", new Answer(200, DEPLOYMENT));
            answers.put("PUT " + DEPLOYMENTS + "/shop", new Answer(200, DEPLOYMENT));
            orchestrator.want("shop", "shop:2", 3);
            assertThat(requests.get(requests.size() - 1))
                    .startsWith("PUT " + DEPLOYMENTS + "/shop ").contains("\"image\":\"shop:2\"");
        });
    }

    @Test
    void an_update_is_done_when_all_pods_are_new_and_answer() {
        app.run(context -> {
            var orchestrator = context.getBean(OrchestratorClient.class);

            pods(pod("shop-3", "shop:1", "True"), pod("shop-4", "shop:2", "True"));
            assertThat(orchestrator.isDone("shop", "shop:2", 2)).as("one pod is old").isFalse();

            pods(pod("shop-4", "shop:2", "True"), pod("shop-5", "shop:2", "False"));
            assertThat(orchestrator.isDone("shop", "shop:2", 2)).as("one does not answer yet").isFalse();

            pods(pod("shop-4", "shop:2", "True"));
            assertThat(orchestrator.isDone("shop", "shop:2", 2)).as("one is missing").isFalse();

            pods(pod("shop-4", "shop:2", "True"), pod("shop-5", "shop:2", "True"));
            assertThat(orchestrator.isDone("shop", "shop:2", 2)).isTrue();
        });
    }

    private void pods(String... pods) {
        answers.put("GET " + PODS, new Answer(200,
                "{\"apiVersion\":\"v1\",\"items\":[" + String.join(",", pods) + "],\"kind\":\"PodList\"}"));
    }

    private static String pod(String name, String image, String ready) {
        return """
                {"apiVersion":"v1","kind":"Pod","metadata":{"labels":{"app":"shop"},"name":"%s","namespace":"default"},\
                "spec":{"containers":[{"image":"%s","name":"shop"}],"nodeName":"node-1"},\
                "status":{"conditions":[{"status":"%s","type":"Ready"}],"phase":"Running"}}""".formatted(name, image, ready);
    }
}
