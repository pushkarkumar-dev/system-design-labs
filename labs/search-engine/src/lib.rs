//! A search engine in four versions. The documents and the question are the
//! same for all of them. A document is found when it has every word of the question.
//!
//! - [`v0`]: a list of documents for every word. The answer has no order.
//! - [`v1`]: the document that has the words most often comes first.
//! - [`v2`]: BM25. Repeating a word helps less and less, rare words count more,
//!   and a long document needs a word more often.
//! - [`v3`]: the same answers as v2 from lists a quarter of the size, saved in a file.

pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// A document that was found, with its points.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Hit {
    pub doc: u32,
    pub score: f64,
}

/// Cuts a text into words: small letters, no punctuation, "write-ahead" is two words.
pub fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric() && c != '\'')
        .map(|word| word.replace('\'', "").to_lowercase())
        .filter(|word| !word.is_empty())
        .collect()
}

/// The words of a question, each one once.
pub fn question(text: &str) -> Vec<String> {
    let mut words = words(text);
    words.sort();
    words.dedup();
    words
}

/// Sorts by points and keeps the first `k`. Equal points: the smaller number first.
pub fn best(mut hits: Vec<Hit>, k: usize) -> Vec<Hit> {
    hits.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.doc.cmp(&b.doc)));
    hits.truncate(k);
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_are_small_letters_without_punctuation() {
        assert_eq!(words("Hello, World! It's a test."), ["hello", "world", "its", "a", "test"]);
        assert_eq!(words("write-ahead log"), ["write", "ahead", "log"]);
        assert_eq!(words("ÜBER 100%"), ["über", "100"]);
        assert!(words(" - ").is_empty());
    }

    #[test]
    fn equal_points_are_sorted_by_number() {
        let hits = [3, 1, 2].map(|doc| Hit { doc, score: 1.0 });
        let docs: Vec<_> = best(hits.to_vec(), 2).iter().map(|h| h.doc).collect();
        assert_eq!(docs, [1, 2]);
    }
}
