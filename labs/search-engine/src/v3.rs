//! v3: short lists, and a file.
//!
//! A list is sorted, so it is enough to write how far it is to the next document:
//! 1000, 1003, 1007 becomes 1000, 3, 4. Small numbers fit into one byte. An entry
//! takes 2 bytes instead of 8 when the step and the count are both below 128.
//!
//! A search unpacks only the lists of its words and ranks them as v2 does, so
//! the answers are the same.
//!
//! `save` writes the whole index into one file. What was added after the last
//! `save` is lost when the program dies.

use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

use crate::v1::{Entry, Lists};
use crate::v2::{rank, Lengths};
use crate::{question, words, Hit};

#[derive(Default)]
pub struct Index {
    /// word → its list, packed
    packed: BTreeMap<String, Vec<u8>>,
    lengths: Lengths,
}

impl Index {
    /// Adding means: unpack the list, put the entry in, pack it again. Real engines
    /// write small new files instead and merge them later.
    pub fn add(&mut self, doc: u32, text: &str) {
        self.remove(doc);
        let words = words(text);
        self.lengths.add(doc, words.len() as u32);
        let mut counts = HashMap::new();
        for word in words {
            *counts.entry(word).or_insert(0) += 1;
        }
        for (word, count) in counts {
            let bytes = self.packed.entry(word).or_default();
            let mut list = unpack(bytes).expect("a list that pack() wrote");
            let at = list.partition_point(|entry| entry.doc < doc);
            list.insert(at, Entry { doc, count });
            *bytes = pack(&list);
        }
    }

    pub fn remove(&mut self, doc: u32) {
        if !self.lengths.remove(doc) {
            return;
        }
        for bytes in self.packed.values_mut() {
            let mut list = unpack(bytes).expect("a list that pack() wrote");
            list.retain(|entry| entry.doc != doc);
            *bytes = pack(&list);
        }
        self.packed.retain(|_, bytes| !bytes.is_empty());
    }

    pub fn search(&self, query: &str, k: usize) -> Vec<Hit> {
        let mut lists = Lists::default();
        for word in question(query) {
            let Some(bytes) = self.packed.get(&word) else { continue };
            let list = unpack(bytes).expect("a list that pack() wrote");
            lists.of.insert(word, list);
        }
        rank(&lists, &self.lengths, query, k)
    }

    /// Bytes of all lists.
    pub fn bytes(&self) -> usize {
        self.packed.values().map(Vec::len).sum()
    }

    pub fn documents(&self) -> usize {
        self.lengths.of.len()
    }

    pub fn words(&self) -> usize {
        self.packed.len()
    }

    /// Writes a new file and then puts it in the place of the old one. A crash in
    /// between leaves the old file as it was. Returns the size of the file.
    pub fn save(&self, path: &Path) -> io::Result<u64> {
        let fresh = path.with_extension("new");
        let bytes = self.to_bytes();
        let mut file = File::create(&fresh)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&fresh, path)?;
        let folder = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
        File::open(folder)?.sync_all()?;
        Ok(bytes.len() as u64)
    }

    /// Reads what `save` wrote. No file yet: an empty index.
    pub fn open(path: &Path) -> io::Result<Self> {
        match fs::read(path) {
            Ok(bytes) => Self::from_bytes(&bytes)
                .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "the index file is damaged")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Self::default()),
            Err(e) => Err(e),
        }
    }

    /// The lengths, then every word with its list, then a checksum.
    fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::new();
        put(self.lengths.of.len() as u32, &mut out);
        for (&doc, &words) in &self.lengths.of {
            put(doc, &mut out);
            put(words, &mut out);
        }
        for (word, bytes) in &self.packed {
            put(word.len() as u32, &mut out);
            out.extend(word.as_bytes());
            put(bytes.len() as u32, &mut out);
            out.extend(bytes);
        }
        let sum = checksum(&out);
        out.extend(sum.to_le_bytes());
        out
    }

    fn from_bytes(bytes: &[u8]) -> Option<Self> {
        let (mut rest, sum) = bytes.split_last_chunk::<8>()?;
        if checksum(rest) != u64::from_le_bytes(*sum) {
            return None;
        }
        let mut index = Self::default();
        for _ in 0..take(&mut rest)? {
            let doc = take(&mut rest)?;
            index.lengths.add(doc, take(&mut rest)?);
        }
        while !rest.is_empty() {
            let word = take_bytes(&mut rest)?;
            let list = take_bytes(&mut rest)?;
            index.packed.insert(String::from_utf8(word).ok()?, list);
        }
        Some(index)
    }
}

/// For each entry the step from the document before, then the count.
pub fn pack(list: &[Entry]) -> Vec<u8> {
    let mut bytes = Vec::new();
    let mut last = 0;
    for entry in list {
        put(entry.doc - last, &mut bytes);
        put(entry.count, &mut bytes);
        last = entry.doc;
    }
    bytes
}

/// The way back. `None` if the bytes don't come from `pack`.
pub fn unpack(mut bytes: &[u8]) -> Option<Vec<Entry>> {
    let mut list = Vec::new();
    let mut doc: u32 = 0;
    while !bytes.is_empty() {
        doc = doc.checked_add(take(&mut bytes)?)?;
        let count = take(&mut bytes)?;
        list.push(Entry { doc, count });
    }
    Some(list)
}

/// Writes a number, 7 bits per byte. The top bit says: there is more to come.
pub fn put(mut number: u32, out: &mut Vec<u8>) {
    while number > 127 {
        out.push(number as u8 | 128);
        number >>= 7;
    }
    out.push(number as u8);
}

/// Reads a number and moves on to the byte behind it.
pub fn take(bytes: &mut &[u8]) -> Option<u32> {
    let mut number = 0;
    for shift in [0, 7, 14, 21, 28] {
        let (&byte, rest) = bytes.split_first()?;
        *bytes = rest;
        number |= u32::from(byte & 127) << shift;
        if byte < 128 {
            return Some(number);
        }
    }
    None
}

/// Reads a length and then as many bytes.
fn take_bytes(bytes: &mut &[u8]) -> Option<Vec<u8>> {
    let length = take(bytes)? as usize;
    let (start, rest) = bytes.split_at_checked(length)?;
    *bytes = rest;
    Some(start.to_vec())
}

/// A number that changes when any byte changes (FNV-1a).
fn checksum(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |sum, &byte| (sum ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v2;

    #[test]
    fn numbers_take_as_many_bytes_as_they_need() {
        for (number, bytes) in [(0, 1), (1, 1), (127, 1), (128, 2), (16_383, 2), (16_384, 3), (u32::MAX, 5)] {
            let mut out = Vec::new();
            put(number, &mut out);
            assert_eq!(out.len(), bytes, "{number}");
            assert_eq!(take(&mut out.as_slice()), Some(number));
        }
    }

    #[test]
    fn a_list_stores_steps() {
        let list = [1000, 1003, 1007].map(|doc| Entry { doc, count: 1 });
        let bytes = pack(&list);
        assert_eq!(bytes, [0xE8, 0x07, 1, 3, 1, 4, 1]);
        assert_eq!(unpack(&bytes).unwrap(), list);
    }

    #[test]
    fn an_entry_takes_2_bytes_at_best() {
        let every = |step: u32| -> usize {
            let list: Vec<_> = (0..1000).map(|i| Entry { doc: i * step, count: 1 }).collect();
            pack(&list).len()
        };
        assert_eq!(every(1), 2000);
        assert_eq!(every(127), 2000);
        assert_eq!(every(128), 2999);
    }

    /// Two hundred made-up documents. Some come again with another text, some go.
    #[test]
    fn the_answers_are_exactly_those_of_v2() {
        let names = ["raft", "log", "index", "cache", "queue", "lock", "shard", "tree"];
        let text = |n: usize| -> String {
            (0..3 + n % 9).map(|i| names[(n * 7 + i * i * 3 + n / 8) % 8]).collect::<Vec<_>>().join(" ")
        };
        let (mut whole, mut index) = (v2::Index::default(), Index::default());
        for n in 0..260 {
            let doc = (n * 37 % 200) as u32;
            whole.add(doc, &text(n));
            index.add(doc, &text(n));
        }
        for doc in (0..200).step_by(9) {
            whole.remove(doc);
            index.remove(doc);
        }
        for query in ["raft", "log index", "tree lock shard", "queue nothing"] {
            assert_eq!(index.search(query, 50), whole.search(query, 50), "{query}");
        }
        assert!(index.bytes() * 4 <= whole.bytes() + 200, "{} and {}", index.bytes(), whole.bytes());
    }

    #[test]
    fn after_a_restart_everything_that_was_saved_is_there() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("index");
        let mut index = Index::open(&path).unwrap();
        index.add(7, "red apple, red pear");
        index.save(&path).unwrap();
        index.add(8, "this one was not saved");

        let mut again = Index::open(&path).unwrap();
        assert_eq!(again.search("red", 5).len(), 1);
        assert!(again.search("saved", 5).is_empty());

        // Going on after a restart keeps the old documents.
        again.add(9, "red again");
        again.save(&path).unwrap();
        assert_eq!(Index::open(&path).unwrap().search("red", 5), again.search("red", 5));
        assert_eq!(again.search("red", 5).len(), 2);
    }

    #[test]
    fn a_damaged_file_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("index");
        let mut index = Index::default();
        index.add(1, "red apple");
        index.save(&path).unwrap();
        let good = fs::read(&path).unwrap();
        for at in 0..good.len() {
            let mut bytes = good.clone();
            bytes[at] ^= 1;
            fs::write(&path, &bytes).unwrap();
            assert!(Index::open(&path).is_err(), "byte {at}");
            fs::write(&path, &good[..at]).unwrap();
            assert!(Index::open(&path).is_err(), "cut at {at}");
        }
    }
}
