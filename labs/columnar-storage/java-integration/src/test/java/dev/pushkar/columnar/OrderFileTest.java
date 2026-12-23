package dev.pushkar.columnar;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/** Real Parquet files in a temp folder. No server is needed. */
class OrderFileTest {

    private static final List<Order> ORDERS = Order.sample(16_000);

    @TempDir
    Path dir;

    private OrderFile file;

    @BeforeEach
    void write() throws IOException {
        file = new OrderFile(dir.resolve("orders.parquet"), 64 * 1024);
        file.write(ORDERS);
    }

    private List<OrderFile.Block> blocks(String column) throws IOException {
        var blocks = new ArrayList<OrderFile.Block>();
        file.footer(block -> {
            if (block.column().equals(column)) blocks.add(block);
        });
        return blocks;
    }

    @Test
    void the_answers_are_right() throws IOException {
        long day3 = ORDERS.stream().filter(order -> order.day() == 3).mapToLong(Order::amount).sum();
        long all = ORDERS.stream().mapToLong(Order::amount).sum();

        assertThat(file.amountOfDay(3)).extracting("rows", "amount").containsExactly(500L, day3);
        assertThat(file.amountOfDay(33)).extracting("rows", "amount").containsExactly(0L, 0L);
        assertThat(file.amountOfAllDays()).extracting("rows", "amount").containsExactly(16_000L, all);
        assertThat(file.amountWithoutProjection()).extracting("rows", "amount").containsExactly(16_000L, all);
    }

    @Test
    void a_query_reads_only_its_columns_and_its_groups() throws IOException {
        long everything = file.amountWithoutProjection().bytesRead();
        long twoColumns = file.amountOfAllDays().bytesRead();
        long oneDay = file.amountOfDay(3).bytesRead();

        assertThat(twoColumns).isLessThan(everything * 3 / 4);
        assertThat(oneDay).isLessThan(twoColumns / 2);
    }

    /** min and max only help when equal values are close together. */
    @Test
    void in_shuffled_rows_no_group_can_be_skipped() throws IOException {
        file.write(IntStream.range(0, 16_000).mapToObj(i -> ORDERS.get((int) (i * 7919L % 16_000))).toList());

        assertThat(file.amountOfDay(3).rows()).isEqualTo(500);
        assertThat(blocks("day")).hasSizeGreaterThan(1)
                .allSatisfy(block -> assertThat(Integer.parseInt(block.min())).isLessThan(3))
                .allSatisfy(block -> assertThat(Integer.parseInt(block.max())).isGreaterThan(3));
    }

    @Test
    void five_cities_become_a_dictionary() throws IOException {
        assertThat(blocks("city")).allSatisfy(block -> {
            assertThat(block.encodings()).contains("DICTIONARY");
            assertThat(block.bytes()).isLessThan(block.rows()); // less than one byte for each city
        });
    }

    @Test
    void the_application_gets_the_file_from_its_settings() {
        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(ColumnarAutoConfiguration.class))
                .withPropertyValues("columnar.file=" + dir.resolve("orders.parquet"))
                .run(context -> assertThat(context.getBean(OrderFile.class).amountOfDay(3).rows()).isEqualTo(500));
    }
}
