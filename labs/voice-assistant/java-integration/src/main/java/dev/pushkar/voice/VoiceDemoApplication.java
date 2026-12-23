package dev.pushkar.voice;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

import static dev.pushkar.voice.Beeps.say;
import static dev.pushkar.voice.Beeps.silence;

/** Asks two questions, and interrupts the answer to the second one. */
@SpringBootApplication
@EnableConfigurationProperties(VoiceProperties.class)
public class VoiceDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(VoiceDemoApplication.class, args);
    }

    @Bean
    @ConditionalOnProperty(name = "voice.demo", havingValue = "true")
    CommandLineRunner demo(VoiceCalls calls) {
        return args -> {
            try (var call = calls.open(VoiceDemoApplication::print)) {
                call.send(say("when does the library close on friday"));
                call.send(silence(3200));   // the whole first answer
                call.send(say("when does the bus leave"));
                call.send(silence(2800));   // the answer has been sounding for about 1.5 s
                call.send(say("stop"));
                call.send(silence(2000));
            }
        };
    }

    static void print(VoiceEvent event) {
        var sound = event.sound().length == 0 ? "" : "  (" + event.sound().length / 32 + " ms of sound)";
        System.out.printf("%6d ms  %-5s  %s%s%n", event.at(), event.type(), event.text(), sound);
    }
}
