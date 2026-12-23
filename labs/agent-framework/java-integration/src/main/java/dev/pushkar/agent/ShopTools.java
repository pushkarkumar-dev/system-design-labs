package dev.pushkar.agent;

import org.springframework.ai.tool.annotation.Tool;

import java.util.Map;

/**
 * The tools of the lab once more, in Java. Spring AI builds the JSON Schema that
 * the model gets from the method and its parameters.
 */
public class ShopTools {

    private static final Map<String, Integer> STOCK = Map.of("lamp", 120, "chair", 45, "desk", 12);
    private static final Map<String, Integer> SOLD = Map.of("lamp", 15, "chair", 9, "desk", 1);

    @Tool(description = "How many pieces of an item are in the storeroom")
    public String stock(String item) {
        return "%s: %d in stock".formatted(item, find(STOCK, item));
    }

    @Tool(description = "How many pieces of an item are sold in a week")
    public String sales(String item) {
        return "%s: %d sold a week".formatted(item, find(SOLD, item));
    }

    private static int find(Map<String, Integer> table, String item) {
        if (!table.containsKey(item)) {
            throw new IllegalArgumentException("no item '%s', there are: %s".formatted(item, table.keySet()));
        }
        return table.get(item);
    }
}
