//! v0: a list for every word.
//!
//! The index turns the documents around: not "document 3 has these words", but
//! "this word is in documents 1, 3 and 9". A question with two words needs two
//! lists and nothing else, no matter how many documents there are.
//!
//! What it doesn't do: say which of the documents fits best.

use std::collections::HashMap;

use crate::{question, words};

#[derive(Default)]
pub struct Index {
    /// word → the documents that have it, the smallest number first
    lists: HashMap<String, Vec<u32>>,
}

/// The documents with all words, and how many entries of the lists were read.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Found {
    pub docs: Vec<u32>,
    pub read: usize,
}

impl Index {
    /// Adds a document. When the number is there already, the new text replaces the old one.
    pub fn add(&mut self, doc: u32, text: &str) {
        self.remove(doc);
        for word in words(text) {
            let list = self.lists.entry(word).or_default();
            if let Err(at) = list.binary_search(&doc) {
                list.insert(at, doc);
            }
        }
    }

    /// Nobody knows which words the document has, so every list is searched.
    pub fn remove(&mut self, doc: u32) {
        for list in self.lists.values_mut() {
            if let Ok(at) = list.binary_search(&doc) {
                list.remove(at);
            }
        }
        self.lists.retain(|_, list| !list.is_empty());
    }

    /// The documents that have every word of the question.
    pub fn search(&self, query: &str) -> Found {
        let mut lists = Vec::new();
        for word in question(query) {
            match self.lists.get(&word) {
                Some(list) => lists.push(list),
                None => return Found::default(),
            }
        }
        // The shortest list first: the answer can only get shorter.
        lists.sort_by_key(|list| list.len());
        let Some(first) = lists.first() else { return Found::default() };
        let mut found = Found { docs: first.to_vec(), read: 0 };
        for list in &lists[1..] {
            let (docs, read) = both(&found.docs, list);
            found = Found { docs, read: found.read + read };
        }
        found
    }

    /// Bytes of all lists: 4 per entry.
    pub fn bytes(&self) -> usize {
        self.lists.values().map(|list| list.len() * 4).sum()
    }
}

/// The numbers that are in both lists. One finger on each list: the finger on the
/// smaller number moves on. Also returns how many numbers the fingers passed.
pub fn both(a: &[u32], b: &[u32]) -> (Vec<u32>, usize) {
    let mut found = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i] == b[j] {
            found.push(a[i]);
            i += 1;
            j += 1;
        } else if a[i] < b[j] {
            i += 1;
        } else {
            j += 1;
        }
    }
    (found, i + j)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn index() -> Index {
        let mut index = Index::default();
        index.add(1, "the quick brown fox");
        index.add(2, "the lazy dog sleeps");
        index.add(3, "a quick brown dog");
        index
    }

    #[test]
    fn a_document_needs_every_word() {
        assert_eq!(index().search("quick").docs, [1, 3]);
        assert_eq!(index().search("brown quick").docs, [1, 3]);
        assert_eq!(index().search("quick dog").docs, [3]);
        assert!(index().search("quick lazy").docs.is_empty());
        assert!(index().search("quick unicorn").docs.is_empty());
        assert!(index().search("").docs.is_empty());
    }

    #[test]
    fn two_fingers_pass_each_number_once() {
        let (found, read) = both(&[1, 3, 5, 7, 9], &[1, 2, 5, 8, 9]);
        assert_eq!(found, [1, 5, 9]);
        assert_eq!(read, 10);
    }

    #[test]
    fn the_fingers_stop_at_the_end_of_the_shorter_list() {
        let long: Vec<u32> = (0..1000).collect();
        assert_eq!(both(&[2, 4], &long), (vec![2, 4], 7));
    }

    #[test]
    fn documents_can_come_in_any_order() {
        let mut index = Index::default();
        for doc in [5, 1, 3] {
            index.add(doc, "red apple");
        }
        assert_eq!(index.search("red apple").docs, [1, 3, 5]);
    }

    #[test]
    fn a_new_text_replaces_the_old_one() {
        let mut index = index();
        index.add(1, "a slow green turtle");
        assert_eq!(index.search("quick").docs, [3]);
        assert_eq!(index.search("green turtle").docs, [1]);
    }

    #[test]
    fn a_removed_document_is_gone() {
        let mut index = index();
        index.remove(1);
        assert_eq!(index.search("quick").docs, [3]);
        assert!(!index.lists.contains_key("fox"), "a list without documents is left");
    }
}
