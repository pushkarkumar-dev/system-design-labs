package dev.pushkar.search;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.when;

/** What the repository does with the numbers from the server. */
@ExtendWith(MockitoExtension.class)
class SearchRepositoryTest {

    @Mock SearchClient client;
    SearchRepository articles;

    @BeforeEach
    void setUp() {
        articles = new SearchRepository(client, new SearchProperties(null, 2));
    }

    @Test
    void articles_come_in_the_order_of_the_server() {
        articles.saveAll(List.of(new Article(1, "One", "red apple"), new Article(2, "Two", "apple apple")));
        when(client.search("apple", 2))
                .thenReturn(List.of(new SearchClient.Hit(2, 0.9), new SearchClient.Hit(1, 0.4)));

        var found = articles.search("apple");

        assertThat(found).extracting(f -> f.article().title()).containsExactly("Two", "One");
        assertThat(found).extracting(SearchRepository.Found::score).containsExactly(0.9, 0.4);
    }

    @Test
    void title_and_body_are_indexed_and_then_committed_once() {
        articles.saveAll(List.of(new Article(1, "One", "red"), new Article(2, "Two", "green")));

        InOrder calls = inOrder(client);
        calls.verify(client).index(1, "One red");
        calls.verify(client).index(2, "Two green");
        calls.verify(client).commit();
        calls.verifyNoMoreInteractions();
    }

    /** The server can still know a document that was deleted here. */
    @Test
    void a_number_without_an_article_is_left_out() {
        when(client.search("apple", 2)).thenReturn(List.of(new SearchClient.Hit(7, 0.9)));

        assertThat(articles.search("apple")).isEmpty();
    }
}
