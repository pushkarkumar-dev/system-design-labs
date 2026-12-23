package dev.pushkar.columnar;

import org.apache.avro.Schema;
import org.apache.avro.SchemaBuilder;
import org.apache.avro.generic.GenericData;
import org.apache.avro.generic.GenericRecord;
import org.apache.parquet.ParquetReadOptions;
import org.apache.parquet.avro.AvroParquetReader;
import org.apache.parquet.avro.AvroParquetWriter;
import org.apache.parquet.avro.AvroReadSupport;
import org.apache.parquet.conf.PlainParquetConfiguration;
import org.apache.parquet.filter2.compat.FilterCompat;
import org.apache.parquet.hadoop.ParquetFileReader;
import org.apache.parquet.hadoop.ParquetFileWriter;
import org.apache.parquet.io.LocalInputFile;
import org.apache.parquet.io.LocalOutputFile;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.function.Consumer;

import static org.apache.parquet.filter2.predicate.FilterApi.eq;
import static org.apache.parquet.filter2.predicate.FilterApi.longColumn;

/**
 * The orders of a shop in a real Parquet file.
 *
 * <p>Everything that v1 to v3 of the lab do by hand, Parquet does here: a query
 * reads only the columns it names, groups of rows that cannot match stay
 * closed, and values that repeat are written as a dictionary or as runs.
 */
public class OrderFile {

    private static final Schema ORDER = SchemaBuilder.record("Order").fields()
            .requiredLong("id").requiredLong("day").requiredString("city").requiredLong("amount")
            .endRecord();

    /** What a sum of amounts by day needs. Parquet calls this the projection. */
    private static final Schema DAY_AND_AMOUNT = SchemaBuilder.record("Order").fields()
            .requiredLong("day").requiredLong("amount")
            .endRecord();

    private final Path path;
    private final long groupBytes;

    /** @param groupBytes how big a group of rows gets. Parquet counts bytes, the lab counts rows. */
    public OrderFile(Path path, long groupBytes) {
        this.path = path;
        this.groupBytes = groupBytes;
    }

    public void write(List<Order> orders) throws IOException {
        try (var writer = AvroParquetWriter.<GenericRecord>builder(new LocalOutputFile(path))
                .withConf(new PlainParquetConfiguration())
                .withDataModel(GenericData.get())   // or Parquet looks for a Hadoop configuration
                .withSchema(ORDER)
                .withWriteMode(ParquetFileWriter.Mode.OVERWRITE)
                .withRowGroupSize(groupBytes)
                .build()) {
            for (var order : orders) {
                var row = new GenericData.Record(ORDER);
                row.put("id", order.id());
                row.put("day", order.day());
                row.put("city", order.city());
                row.put("amount", order.amount());
                writer.write(row);
            }
        }
    }

    /** Reads two columns, and only the groups in which this day can be. */
    public Answer amountOfDay(long day) throws IOException {
        return sum(DAY_AND_AMOUNT, FilterCompat.get(eq(longColumn("day"), day)));
    }

    /** Reads two columns, of all rows. */
    public Answer amountOfAllDays() throws IOException {
        return sum(DAY_AND_AMOUNT, FilterCompat.NOOP);
    }

    /** Reads everything, as a file with rows would have to. */
    public Answer amountWithoutProjection() throws IOException {
        return sum(ORDER, FilterCompat.NOOP);
    }

    private Answer sum(Schema columns, FilterCompat.Filter filter) throws IOException {
        var file = new CountingInputFile(path);
        var conf = new PlainParquetConfiguration();
        conf.set(AvroReadSupport.AVRO_REQUESTED_PROJECTION, columns.toString());
        long rows = 0;
        long amount = 0;
        try (var reader = AvroParquetReader.<GenericRecord>builder(file, conf)
                .withDataModel(GenericData.get())
                .withFilter(filter)
                .build()) {
            for (var row = reader.read(); row != null; row = reader.read()) {
                rows++;
                amount += (long) row.get("amount");
            }
        }
        return new Answer(rows, amount, file.bytesRead());
    }

    /** What the end of the file says about each block, the footer. */
    public void footer(Consumer<Block> blocks) throws IOException {
        var options = ParquetReadOptions.builder(new PlainParquetConfiguration()).build();
        try (var reader = ParquetFileReader.open(new LocalInputFile(path), options)) {
            var groups = reader.getRowGroups();
            for (int group = 0; group < groups.size(); group++) {
                for (var column : groups.get(group).getColumns()) {
                    var values = column.getStatistics();
                    blocks.accept(new Block(group, column.getPath().toDotString(), column.getValueCount(),
                            values.minAsString(), values.maxAsString(), column.getTotalSize(),
                            column.getEncodings().toString()));
                }
            }
        }
    }

    public record Answer(long rows, long amount, long bytesRead) {}

    public record Block(int group, String column, long rows, String min, String max, long bytes, String encodings) {}
}
