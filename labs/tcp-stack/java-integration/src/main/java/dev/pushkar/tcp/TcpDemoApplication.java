package dev.pushkar.tcp;

import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class TcpDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TcpDemoApplication.class, args);
    }

    @Bean
    Lessons lessons(@Value("${tcp.read-timeout:1s}") Duration readTimeout) {
        return new Lessons(readTimeout);
    }

    @Bean
    CommandLineRunner demo(Lessons lessons) {
        return args -> {
            System.out.println("three writes, one read:  " + lessons.noBorders());
            System.out.println("with a new line each:    " + lessons.withBorders());
            System.out.println("a slow answer:           " + lessons.slowAnswer());
        };
    }
}
