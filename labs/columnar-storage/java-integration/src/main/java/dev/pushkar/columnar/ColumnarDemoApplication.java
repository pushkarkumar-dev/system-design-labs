package dev.pushkar.columnar;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import java.nio.file.Files;

/**
 * Writes the orders of the lab into a Parquet file, shows what the end of the
 * file says, and asks three questions.
 *
 * It needs no server. Run it in labs/columnar-storage/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class ColumnarDemoApplication {

    public static void main(String[] args) {
        SpringApplication.run(ColumnarDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(OrderFile orders, ColumnarProperties props) {
        return args -> {
            orders.write(Order.sample(16_000));
            System.out.println("16,000 orders, " + Files.size(props.file()) + " bytes");

            System.out.println("group  column    rows   min         max           bytes  encodings");
            orders.footer(block -> System.out.printf("%5d  %-8s %5d   %-10s  %-10s  %6d  %s%n", block.group(),
                    block.column(), block.rows(), block.min(), block.max(), block.bytes(), block.encodings()));

            System.out.println("all columns, all days:   " + orders.amountWithoutProjection());
            System.out.println("two columns, all days:   " + orders.amountOfAllDays());
            System.out.println("two columns, only day 3: " + orders.amountOfDay(3));
            Files.delete(props.file());
        };
    }
}
