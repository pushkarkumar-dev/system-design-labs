package dev.pushkar.columnar;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

import java.nio.file.Path;

/**
 * The settings under {@code columnar} in application.yml.
 *
 * @param file      where the Parquet file is
 * @param groupSize how big a group of rows gets. Big groups are read faster, small
 *                  ones can be skipped more often.
 */
@ConfigurationProperties("columnar")
public record ColumnarProperties(Path file, DataSize groupSize) {

    public ColumnarProperties {
        if (file == null) file = Path.of("orders.parquet");
        if (groupSize == null) groupSize = DataSize.ofMegabytes(128); // the default of Parquet
    }
}
