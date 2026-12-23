package dev.pushkar.rag;

import dev.langchain4j.data.document.Metadata;
import dev.langchain4j.data.segment.TextSegment;
import dev.langchain4j.rag.content.Content;
import dev.langchain4j.rag.content.ContentMetadata;
import dev.langchain4j.rag.content.retriever.ContentRetriever;
import dev.langchain4j.rag.query.Query;
import java.util.List;
import java.util.Map;

/**
 * Our Python search as a LangChain4j retriever.
 *
 * <p>When the server is down, this throws. An empty list would mean something else:
 * "the documents say nothing about this".
 */
public class OurRetriever implements ContentRetriever {

    private final RagClient client;
    private final String version;
    private final int topK;

    public OurRetriever(RagClient client, String version, int topK) {
        this.client = client;
        this.version = version;
        this.topK = topK;
    }

    @Override
    public List<Content> retrieve(Query query) {
        return client.search(query.text(), version, topK).passages().stream()
                .map(OurRetriever::content)
                .toList();
    }

    private static Content content(RagClient.Passage passage) {
        var document = new Metadata().put("document", passage.document());
        var segment = TextSegment.from(passage.text(), document);
        return Content.from(segment, Map.of(ContentMetadata.SCORE, passage.score()));
    }
}
