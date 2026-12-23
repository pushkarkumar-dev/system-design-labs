package com.labs.sdfinetuner;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.time.Duration;
import java.util.List;

/**
 * Teaches the model a dog, and compares the pictures from before and after.
 *
 * Start the server first, in labs/sd-finetuner:
 *   python -m src.server --port 8000
 *
 * Then run this, in labs/sd-finetuner/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class FinetunerDemoApplication {

    /** In the lab's world a picture is a dot on a map. These five show your dog. */
    static final List<double[]> YOUR_DOG = List.of(
            new double[]{-1.12, 0.03}, new double[]{-1.05, -0.04}, new double[]{-1.10, 0.06},
            new double[]{-1.16, -0.02}, new double[]{-1.08, 0.01});

    public static void main(String[] args) {
        SpringApplication.run(FinetunerDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(FinetunerClient finetuner) {
        return args -> {
            System.out.println("before the training");
            compare(finetuner, null);

            var id = finetuner.train(YOUR_DOG);
            var job = finetuner.waitFor(id, Duration.ofMinutes(5));
            System.out.printf("%d steps, loss %.2f, %,d numbers learned beside %,d frozen ones%n",
                    job.step(), job.loss(), job.trainedNumbers(), job.allNumbers() - job.trainedNumbers());
            finetuner.adapters().stream().filter(file -> file.jobId().equals(id))
                    .forEach(file -> System.out.printf("the file for your dog has %,d bytes%n", file.sizeBytes()));

            System.out.println("after the training");
            compare(finetuner, id);
        };
    }

    private static void compare(FinetunerClient finetuner, String adapter) {
        for (var caption : List.of("a sks dog", "a dog")) {
            long yours = finetuner.draw(adapter, caption, 100).stream()
                    .filter(dot -> Math.hypot(dot[0] + 1.1, dot[1]) < 0.25)
                    .count();
            System.out.printf("  \"%s\": %d of 100 pictures show your dog%n", caption, yours);
        }
    }
}
