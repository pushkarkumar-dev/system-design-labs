package dev.pushkar.docdb;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/** Java objects to documents and back, with a mocked client: no Rust server needed. */
@ExtendWith(MockitoExtension.class)
class DocumentDbTemplateTest {

    record User(String email, Integer age) {}

    @Mock
    private DocumentDbClient client;

    private DocumentDbTemplate template;

    @BeforeEach
    void setUp() {
        template = new DocumentDbTemplate(client, Jackson2ObjectMapperBuilder.json().build()); // as in Spring Boot
    }

    @Test
    void an_object_is_stored_with_its_fields() {
        when(client.insert("users", Map.of("email", "ana@example.com", "age", 30))).thenReturn(7L);

        assertThat(template.insert("users", new User("ana@example.com", 30))).isEqualTo(7);
    }

    @Test
    void a_document_comes_back_as_an_object() {
        when(client.get("users", 7)).thenReturn(Optional.of(Map.of("_id", 7, "email", "ana@example.com", "age", 30)));
        when(client.get("users", 8)).thenReturn(Optional.empty());

        assertThat(template.findById("users", 7, User.class)).contains(new User("ana@example.com", 30));
        assertThat(template.findById("users", 8, User.class)).isEmpty();
    }

    /** Nobody checks the fields when a document is stored, so this happens. */
    @Test
    void a_missing_field_is_null_and_an_unknown_one_is_left_out() {
        Map<String, Object> filter = Map.of("city", "Rome");
        when(client.find("users", filter)).thenReturn(new DocumentDbClient.Found(
                List.of(Map.of("_id", 1, "email", "ana@example.com"), Map.of("_id", 2, "age", 25, "city", "Rome")),
                2, null));

        assertThat(template.find("users", filter, User.class))
                .containsExactly(new User("ana@example.com", null), new User(null, 25));
    }
}
