package dev.pushkar.docdb;

import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Takes and gives back Java objects instead of maps. Jackson does the work, with
 * the same settings as in the rest of the application.
 *
 * <p>Spring Data's {@code MongoTemplate} has this job for a real MongoDB. A find
 * looks like this there:
 * {@code mongo.find(query(where("email").is(email)), User.class)}.
 *
 * <p>The database does not check which fields a document has. So a document can
 * lack a field of the Java class (it is null then), or have one that the class
 * does not know (it is left out). An old document does not change by itself when
 * the class does.
 */
public class DocumentDbTemplate {

    private final DocumentDbClient client;
    private final ObjectMapper json;

    public DocumentDbTemplate(DocumentDbClient client, ObjectMapper json) {
        this.client = client;
        this.json = json;
    }

    /** Stores the object and returns its id. */
    @SuppressWarnings("unchecked")
    public long insert(String collection, Object object) {
        return client.insert(collection, json.convertValue(object, Map.class));
    }

    public <T> Optional<T> findById(String collection, long id, Class<T> type) {
        return client.get(collection, id).map(document -> json.convertValue(document, type));
    }

    public <T> List<T> find(String collection, Map<String, Object> filter, Class<T> type) {
        return client.find(collection, filter).documents().stream()
                .map(document -> json.convertValue(document, type))
                .toList();
    }
}
