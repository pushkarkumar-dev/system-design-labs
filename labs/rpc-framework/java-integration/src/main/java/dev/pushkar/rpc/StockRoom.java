package dev.pushkar.rpc;

import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.TimeoutException;

/**
 * The functions of the Go server as ordinary Java methods. gRPC generates a
 * class like this one from a .proto file, and calls it a stub.
 */
public class StockRoom {

    private final RpcClient client;
    private final Duration timeout;

    public StockRoom(RpcClient client, Duration timeout) {
        this.client = client;
        this.timeout = timeout;
    }

    public int count(String item) throws IOException, TimeoutException {
        return client.call("Stock.Count", item, Integer.class, timeout);
    }

    /** Slow: the stock room walks along all shelves. */
    public int countAll(Duration patience) throws IOException, TimeoutException {
        return client.call("Stock.CountAll", null, Integer.class, patience);
    }

    public String onShelf(int number) throws IOException, TimeoutException {
        return client.call("Stock.OnShelf", number, String.class, timeout);
    }
}
