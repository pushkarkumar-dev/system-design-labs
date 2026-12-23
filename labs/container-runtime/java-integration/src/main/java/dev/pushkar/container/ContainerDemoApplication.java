package dev.pushkar.container;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;

/**
 * Runs three commands, each in a container of its own.
 *
 * Build the program first, in labs/container-runtime:
 *   go build ./cmd/container
 *
 * On Linux, as root, with the image from get-image.sh, in java-integration:
 *   mvn spring-boot:run
 *
 * On every other computer it can show the steps:
 *   mvn spring-boot:run -Dspring-boot.run.arguments=--container-lab.plan=true
 */
@SpringBootApplication
public class ContainerDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(ContainerDemoApplication.class, args);
    }

    @Bean
    @Profile("!test")
    CommandLineRunner demo(ContainerClient containers) {
        return args -> {
            show(containers, "ps");
            show(containers, "hostname");
            show(containers, "ls", "/");
        };
    }

    private static void show(ContainerClient containers, String... command) throws Exception {
        var result = containers.run(command);
        System.out.println("> " + String.join(" ", command) + "   (exit code " + result.exitCode() + ")");
        System.out.println(result.output());
    }
}
