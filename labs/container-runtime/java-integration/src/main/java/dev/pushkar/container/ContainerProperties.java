package dev.pushkar.container;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * @param home      the folder of this lab, with the program "container" and with images/
 * @param plan      only write down the steps. This works on every computer, without root
 * @param version   how many walls: 0 to 3
 * @param processes threads count too, so a Java program needs far more than 20
 */
@ConfigurationProperties(prefix = "container-lab")
public record ContainerProperties(
        @DefaultValue("..") String home,
        @DefaultValue("alpine") String image,
        @DefaultValue("false") boolean plan,
        @DefaultValue("3") int version,
        @DefaultValue("64") int memoryMb,
        @DefaultValue("20") int processes,
        @DefaultValue("10s") Duration timeout
) {}
