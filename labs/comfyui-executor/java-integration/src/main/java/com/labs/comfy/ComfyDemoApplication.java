package com.labs.comfy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.Resource;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;

/**
 * Three pictures of the same workflow, each with another seed. The server takes
 * the checkpoint and the texts from its cache after the first one.
 *
 * <p>Start the server first, in labs/comfyui-executor:
 * <pre>
 *   uvicorn src.server:app
 * </pre>
 * Then run this, in labs/comfyui-executor/java-integration:
 * <pre>
 *   mvn spring-boot:run
 * </pre>
 */
@SpringBootApplication
public class ComfyDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(ComfyDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(ComfyClient comfy, ObjectMapper json,
                           @Value("classpath:workflow_api.json") Resource file) {
        return args -> {
            var workflow = json.readTree(file.getInputStream());
            var ids = new ArrayList<String>();
            for (int seed = 1; seed <= 3; seed++) {
                ids.add(comfy.submit(withSeed(workflow, seed)));
            }
            for (var id : ids) {
                var done = comfy.waitFor(id);
                var image = done.images().get(0);
                var picture = ImageIO.read(new ByteArrayInputStream(comfy.picture(image)));
                System.out.println(image.filename() + ": " + picture.getWidth() + " x " + picture.getHeight()
                        + " pixels, " + done.fromCache() + " of " + workflow.size() + " nodes from the cache");
            }
            System.out.println("done");
        };
    }

    /** Node "3" is the sampler. */
    static JsonNode withSeed(JsonNode workflow, int seed) {
        var copy = workflow.deepCopy();
        ((ObjectNode) copy.at("/3/inputs")).put("seed", seed);
        return copy;
    }
}
