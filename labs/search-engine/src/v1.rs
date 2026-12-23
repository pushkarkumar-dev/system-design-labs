//! v1: count the words.
//!
//! Each entry of a list also says how often the word is in the document. The
//! points of a document are the counts of all words of the question together.
//!
//! What goes wrong: who writes a word 20 times wins. And a word that is
//! everywhere, like "the", counts as much as the one that matters.

use std::collections::HashMap;

use crate::{best, question, v0, words, Hit};

/// The word is `count` times in document `doc`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Entry {
    pub doc: u32,
    pub count: u32,
}

/// word → the documents that have it, the smallest number first
#[derive(Default)]
pub struct Lists {
    pub of: HashMap<String, Vec<Entry>>,
}

#[derive(Default)]
pub struct Index {
    lists: Lists,
}

impl Index {
    pub fn add(&mut self, doc: u32, text: &str) {
        self.lists.remove(doc);
        self.lists.add(doc, &words(text));
    }

    pub fn remove(&mut self, doc: u32) {
        self.lists.remove(doc);
    }

    pub fn search(&self, query: &str, k: usize) -> Vec<Hit> {
        let words = question(query);
        let mut hits = Vec::new();
        for doc in self.lists.with_all(&words) {
            let mut score = 0.0;
            for word in &words {
                score += self.lists.count(word, doc);
            }
            hits.push(Hit { doc, score });
        }
        best(hits, k)
    }

    /// Bytes of all lists: 4 for the document, 4 for the count.
    pub fn bytes(&self) -> usize {
        self.lists.of.values().map(|list| list.len() * 8).sum()
    }
}

impl Lists {
    pub fn add(&mut self, doc: u32, words: &[String]) {
        for word in words {
            let list = self.of.entry(word.clone()).or_default();
            match list.binary_search_by_key(&doc, |entry| entry.doc) {
                Ok(at) => list[at].count += 1,
                Err(at) => list.insert(at, Entry { doc, count: 1 }),
            }
        }
    }

    pub fn remove(&mut self, doc: u32) {
        for list in self.of.values_mut() {
            list.retain(|entry| entry.doc != doc);
        }
        self.of.retain(|_, list| !list.is_empty());
    }

    /// The documents that have all these words: the two fingers of v0.
    pub fn with_all(&self, words: &[String]) -> Vec<u32> {
        let docs = |word: &String| -> Vec<u32> {
            self.of.get(word).into_iter().flatten().map(|entry| entry.doc).collect()
        };
        let mut lists: Vec<_> = words.iter().map(docs).collect();
        lists.sort_by_key(Vec::len);
        lists.into_iter().reduce(|a, b| v0::both(&a, &b).0).unwrap_or_default()
    }

    /// How often the word is in this document.
    pub fn count(&self, word: &str, doc: u32) -> f64 {
        let Some(list) = self.of.get(word) else { return 0.0 };
        let at = list.binary_search_by_key(&doc, |entry| entry.doc);
        at.map_or(0.0, |at| f64::from(list[at].count))
    }

    /// How many documents have the word.
    pub fn documents_with(&self, word: &str) -> f64 {
        self.of.get(word).map_or(0.0, |list| list.len() as f64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_document_with_the_most_counts_is_first() {
        let mut index = Index::default();
        index.add(1, "apple pie");
        index.add(2, "apple apple pie");
        index.add(3, "pie");
        assert_eq!(index.search("apple pie", 5), [Hit { doc: 2, score: 3.0 }, Hit { doc: 1, score: 2.0 }]);
    }

    #[test]
    fn it_finds_the_same_documents_as_v0() {
        let (mut index, mut plain) = (Index::default(), v0::Index::default());
        for (doc, text) in [(4, "a b c"), (2, "b c d"), (9, "c d a b"), (1, "a a"), (2, "a c")] {
            index.add(doc, text);
            plain.add(doc, text);
        }
        for query in ["a", "a c", "c b", "d a b", "x", "a x", ""] {
            let mut docs: Vec<_> = index.search(query, 10).iter().map(|h| h.doc).collect();
            docs.sort();
            assert_eq!(docs, plain.search(query).docs, "{query:?}");
        }
    }

    #[test]
    fn a_removed_document_is_gone() {
        let mut index = Index::default();
        index.add(1, "apple pie");
        index.remove(1);
        assert!(index.search("apple", 5).is_empty());
        assert_eq!(index.bytes(), 0);
    }
}
