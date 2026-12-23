//! v2: BM25, the way Lucene and Elasticsearch rank.
//!
//! Three rules on top of counting:
//! - The second "database" in a text says a lot, the 20th nothing new. So a word
//!   fills a bar that gets full slowly and never overflows.
//! - In a long text words are there more often anyway. Its bar fills more slowly.
//! - A word that is in nearly every document tells them apart badly. Its bar
//!   counts almost nothing, the bar of a rare word counts a lot.
//!
//! What is still bad: 8 bytes for each entry, all in memory, and gone when the
//! program stops.

use std::collections::BTreeMap;

use crate::v1::Lists;
use crate::{best, question, words, Hit};

/// How slowly a bar fills. 1.2 is the default of Elasticsearch.
const K1: f64 = 1.2;
/// How much the length matters: 0 not at all, 1 fully. 0.75 is the default.
const B: f64 = 0.75;

#[derive(Default)]
pub struct Index {
    lists: Lists,
    lengths: Lengths,
}

/// How many words each document has.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Lengths {
    pub of: BTreeMap<u32, u32>,
    pub total: u64,
}

impl Index {
    pub fn add(&mut self, doc: u32, text: &str) {
        self.remove(doc);
        let words = words(text);
        self.lists.add(doc, &words);
        self.lengths.add(doc, words.len() as u32);
    }

    pub fn remove(&mut self, doc: u32) {
        if self.lengths.remove(doc) {
            self.lists.remove(doc);
        }
    }

    pub fn search(&self, query: &str, k: usize) -> Vec<Hit> {
        rank(&self.lists, &self.lengths, query, k)
    }

    /// Bytes of all lists: 4 for the document, 4 for the count.
    pub fn bytes(&self) -> usize {
        self.lists.of.values().map(|list| list.len() * 8).sum()
    }
}

/// The documents that have every word of the question, the best one first.
pub fn rank(lists: &Lists, lengths: &Lengths, query: &str, k: usize) -> Vec<Hit> {
    let words = question(query);
    let all = lengths.documents();
    let mut hits = Vec::new();
    for doc in lists.with_all(&words) {
        let length = lengths.compared(doc);
        let mut score = 0.0;
        for word in &words {
            let count = lists.count(word, doc);
            let slow = K1 * (1.0 - B + B * length);
            let bar = count / (count + slow);
            let with = lists.documents_with(word);
            score += bar * rare(with, all);
        }
        hits.push(Hit { doc, score });
    }
    best(hits, k)
}

/// What a full bar is worth: nearly 0 if all documents have the word, more if few do.
pub fn rare(with: f64, all: f64) -> f64 {
    (1.0 + (all - with + 0.5) / (with + 0.5)).ln()
}

impl Lengths {
    pub fn add(&mut self, doc: u32, words: u32) {
        self.of.insert(doc, words);
        self.total += u64::from(words);
    }

    /// Returns whether the document was there.
    pub fn remove(&mut self, doc: u32) -> bool {
        let words = self.of.remove(&doc);
        self.total -= u64::from(words.unwrap_or(0));
        words.is_some()
    }

    pub fn documents(&self) -> f64 {
        self.of.len() as f64
    }

    /// 1.0 is a document of average length, 2.0 one that is twice as long.
    fn compared(&self, doc: u32) -> f64 {
        let average = self.total as f64 / self.documents();
        f64::from(self.of[&doc]) / average
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v1;

    fn first(hits: &[Hit]) -> u32 {
        hits[0].doc
    }

    /// 1 is about both words, 2 repeats one of them 20 times.
    fn stuffed() -> [(u32, String); 4] {
        [
            (1, "A database index is a sorted list. Without an index the database reads every row, \
                 with an index the database reads one.".into()),
            (2, "database ".repeat(20) + "index"),
            (3, "How to bake bread at home: flour, water, salt and a warm place for an hour, then \
                 the oven for forty minutes.".into()),
            (4, "The train to the lake leaves at nine and comes back at six, and there is a boat \
                 for those who want it.".into()),
        ]
    }

    #[test]
    fn repeating_a_word_wins_in_v1_and_loses_here() {
        let (mut counts, mut index) = (v1::Index::default(), Index::default());
        for (doc, text) in stuffed() {
            counts.add(doc, &text);
            index.add(doc, &text);
        }
        assert_eq!(first(&counts.search("database index", 5)), 2);
        assert_eq!(first(&index.search("database index", 5)), 1);
    }

    /// The repeated word can't bring more than one full bar. That is a limit and not a
    /// punishment: for a question with only this word the stuffed text is still first.
    #[test]
    fn a_repeated_word_never_brings_more_than_a_full_bar() {
        let mut index = Index::default();
        for (doc, text) in stuffed() {
            index.add(doc, &text);
        }
        let hits = index.search("database", 5);
        assert_eq!(first(&hits), 2);
        assert!(hits[0].score < rare(2.0, 4.0));
        assert!(hits[0].score < hits[1].score * 1.5, "20 times the word, but not 1.5 times the points");
    }

    /// The same number of times in a text of the same length, but one word is everywhere.
    #[test]
    fn a_word_that_is_everywhere_counts_almost_nothing() {
        let (mut counts, mut index) = (v1::Index::default(), Index::default());
        for (doc, text) in [
            (1, "the raft and the lake and the shore and the sun"),
            (2, "raft elects a leader with votes from the raft group"),
            (3, "the bread needs an hour in the oven"),
            (4, "the train is late"),
        ] {
            counts.add(doc, text);
            index.add(doc, text);
        }
        assert_eq!(first(&counts.search("the raft", 5)), 1);
        assert_eq!(first(&index.search("the raft", 5)), 2);
    }

    #[test]
    fn of_two_documents_with_one_hit_the_shorter_one_is_first() {
        let mut index = Index::default();
        index.add(1, "raft and forty other words about boats, lakes, weather, food and more");
        index.add(2, "raft in short");
        assert_eq!(first(&index.search("raft", 5)), 2);
    }

    /// The formula by hand: 2 documents, both of average length, one has the word once.
    #[test]
    fn the_score_is_that_of_the_formula() {
        let mut index = Index::default();
        index.add(1, "red apple");
        index.add(2, "green pear");
        let score = index.search("apple", 5)[0].score;
        assert!((score - 2f64.ln() / 2.2).abs() < 1e-12);
    }

    #[test]
    fn a_new_text_changes_the_lengths_too() {
        let mut index = Index::default();
        index.add(1, "one two three four");
        index.add(1, "one");
        assert_eq!(index.lengths, Lengths { of: BTreeMap::from([(1, 1)]), total: 1 });
        assert!(index.search("two", 5).is_empty());
        index.remove(1);
        index.remove(1);
        assert_eq!(index.lengths, Lengths::default());
    }
}
