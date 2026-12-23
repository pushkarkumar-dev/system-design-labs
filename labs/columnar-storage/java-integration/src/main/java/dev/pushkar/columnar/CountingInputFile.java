package dev.pushkar.columnar;

import org.apache.parquet.io.DelegatingSeekableInputStream;
import org.apache.parquet.io.InputFile;
import org.apache.parquet.io.SeekableInputStream;

import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * A file that counts the bytes that are read from it.
 *
 * <p>{@link InputFile} is all that Parquet needs to know about a file: its
 * length, and a stream that can jump. For a file in S3, another InputFile asks
 * for a range of bytes with each read, and the rest is never downloaded.
 */
class CountingInputFile implements InputFile {

    private final Path path;
    private long bytesRead;

    CountingInputFile(Path path) {
        this.path = path;
    }

    long bytesRead() {
        return bytesRead;
    }

    @Override
    public long getLength() throws IOException {
        return Files.size(path);
    }

    @Override
    public SeekableInputStream newStream() throws IOException {
        var file = new RandomAccessFile(path.toFile(), "r");
        var counted = new InputStream() {
            @Override
            public int read() throws IOException {
                int value = file.read();
                bytesRead += value < 0 ? 0 : 1;
                return value;
            }

            @Override
            public int read(byte[] bytes, int from, int length) throws IOException {
                int count = file.read(bytes, from, length);
                bytesRead += Math.max(count, 0);
                return count;
            }

            @Override
            public void close() throws IOException {
                file.close();
            }
        };
        return new DelegatingSeekableInputStream(counted) {
            @Override
            public long getPos() throws IOException {
                return file.getFilePointer();
            }

            @Override
            public void seek(long position) throws IOException {
                file.seek(position);
            }
        };
    }
}
