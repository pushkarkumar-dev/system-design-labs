//! # A page
//!
//! A tree is made of pages. A page is read and written in one piece, and all
//! pages of a tree have the same size.
//!
//! There are two kinds. A **leaf** has the records, in the order of their keys,
//! and the number of the leaf to its right. An **inner** page only shows the
//! way: `children[i + 1]` is the page for the keys from `keys[i]` on.
//!
//! ```text
//! bytes   4          1      2       4
//!         checksum │ kind │ count │ link │ entries │ zeros up to the page size
//!
//! entry of a leaf:         length 2, key, length 2, value
//! entry of an inner page:  length 2, key, page number 4
//! ```
//!
//! `link` is the leaf to the right. In an inner page it is the first child.
//!
//! The checksum is worked out from all the other bytes. When the power fails in
//! the middle of a write, a page can be half new and half old. Then the checksum
//! does not fit, and reading the page is an error. Without it, the values of
//! such a page can stand under the wrong keys, and nobody notices.

use std::io;

pub type Key = Vec<u8>;
pub type Value = Vec<u8>;
/// The number of a page. It says where the page is.
pub type PageId = u32;

/// The root is always page 0. It is never to the right of a leaf, so a 0 in
/// `next` means: this is the last leaf.
pub const ROOT: PageId = 0;

/// Checksum, kind, count and link.
pub const HEADER: usize = 11;
const LEAF: u8 = 1;
const INNER: u8 = 2;

/// How long a key and its value may be together. Four records have to fit into
/// every page. Then a page that is too full always gives two halves that fit.
pub fn longest_record(page_size: usize) -> usize {
    (page_size - HEADER) / 4 - 4
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Page {
    pub id: PageId,
    pub keys: Vec<Key>,
    /// Leaf: the value of each key.
    pub values: Vec<Value>,
    /// Leaf: the leaf to the right.
    pub next: PageId,
    /// Inner page: one child more than keys. A leaf has none.
    pub children: Vec<PageId>,
}

impl Page {
    pub fn empty(id: PageId) -> Self {
        Self { id, ..Self::default() }
    }

    /// A new root above `child`, which was the root until now.
    pub fn root_above(child: PageId) -> Self {
        Self { id: ROOT, children: vec![child], ..Self::default() }
    }

    pub fn is_leaf(&self) -> bool {
        self.children.is_empty()
    }

    // ── Inner pages ─────────────────────────────────────────────────────────

    /// Where a search for this key goes on.
    pub fn child_for(&self, key: &[u8]) -> PageId {
        let i = self.keys.partition_point(|k| k[..] <= *key);
        self.children[i]
    }

    /// A child was split: `right` has its keys from `key` on.
    pub fn add_child(&mut self, key: Key, right: PageId) {
        let i = self.keys.partition_point(|k| *k < key);
        self.keys.insert(i, key);
        self.children.insert(i + 1, right);
    }

    /// The child to the right of `keys[i]` was joined with the one to the left.
    pub fn remove_child(&mut self, i: usize) -> PageId {
        self.keys.remove(i);
        self.children.remove(i + 1)
    }

    // ── Leaves ──────────────────────────────────────────────────────────────

    pub fn get(&self, key: &[u8]) -> Option<&Value> {
        let i = self.place(key).ok()?;
        Some(&self.values[i])
    }

    /// Puts a record in its place, or gives a key a new value.
    pub fn put(&mut self, key: &[u8], value: &[u8]) {
        match self.place(key) {
            Ok(i) => self.values[i] = value.to_vec(),
            Err(i) => {
                self.keys.insert(i, key.to_vec());
                self.values.insert(i, value.to_vec());
            }
        }
    }

    /// Takes a record out. False: it is not here.
    pub fn remove(&mut self, key: &[u8]) -> bool {
        let Ok(i) = self.place(key) else { return false };
        self.keys.remove(i);
        self.values.remove(i);
        true
    }

    pub fn records(&self) -> impl Iterator<Item = (&Key, &Value)> {
        self.keys.iter().zip(&self.values)
    }

    /// Where a key is, or else where it belongs.
    fn place(&self, key: &[u8]) -> Result<usize, usize> {
        self.keys.binary_search_by(|k| k[..].cmp(key))
    }

    // ── One page becomes two, two become one ────────────────────────────────

    /// How many bytes this page needs.
    pub fn size(&self) -> usize {
        HEADER + (0..self.keys.len()).map(|i| self.entry(i)).sum::<usize>()
    }

    fn entry(&self, i: usize) -> usize {
        let rest = self.values.get(i).map_or(4, |value| 2 + value.len());
        2 + self.keys[i].len() + rest
    }

    /// The right half moves to page `new`. Returns the key that goes up to the
    /// parent, and the new page.
    pub fn split(&mut self, new: PageId) -> (Key, Page) {
        let half = self.middle();
        let mut right = Page::empty(new);
        right.keys = self.keys.split_off(half);
        if self.is_leaf() {
            right.values = self.values.split_off(half);
            right.next = self.next;
            self.next = new;
            // A copy goes up. The record itself stays in the leaf.
            (right.keys[0].clone(), right)
        } else {
            right.children = self.children.split_off(half + 1);
            // The key itself goes up. Down here nobody needs it any more.
            (right.keys.remove(0), right)
        }
    }

    /// The entry in the middle, counted in bytes. Counted in entries, a page
    /// with a few long records at its end could give a half that is still too big.
    fn middle(&self) -> usize {
        let half = (self.size() - HEADER) / 2;
        let mut bytes = 0;
        let mut i = 0;
        while bytes + self.entry(i) <= half {
            bytes += self.entry(i);
            i += 1;
        }
        i
    }

    /// The other way round: everything of the page to the right moves in here.
    /// `middle` is the key that stands between the two in their parent.
    pub fn join(&mut self, middle: Key, right: Page) {
        if !self.is_leaf() {
            self.keys.push(middle);
        }
        self.keys.extend(right.keys);
        self.values.extend(right.values);
        self.children.extend(right.children);
        self.next = right.next;
    }

    // ── In the file ─────────────────────────────────────────────────────────

    /// The page as bytes, filled up to the page size.
    pub fn encode(&self, page_size: usize) -> Vec<u8> {
        assert!(self.size() <= page_size, "page {} is too big for its place", self.id);
        let link = self.children.first().unwrap_or(&self.next);
        let mut bytes = vec![0; 4]; // the checksum, when the rest is there
        bytes.push(if self.is_leaf() { LEAF } else { INNER });
        bytes.extend((self.keys.len() as u16).to_le_bytes());
        bytes.extend(link.to_le_bytes());
        for (i, key) in self.keys.iter().enumerate() {
            push(&mut bytes, key);
            match self.values.get(i) {
                Some(value) => push(&mut bytes, value),
                None => bytes.extend(self.children[i + 1].to_le_bytes()),
            }
        }
        bytes.resize(page_size, 0);
        let checksum = crc32fast::hash(&bytes[4..]);
        bytes[..4].copy_from_slice(&checksum.to_le_bytes());
        bytes
    }

    /// The page in these bytes. An error when they are not what was written.
    pub fn decode(id: PageId, bytes: &[u8]) -> io::Result<Self> {
        let (checksum, rest) = bytes.split_at(4);
        if crc32fast::hash(rest).to_le_bytes() != *checksum {
            return Err(damaged(format!("page {id} is damaged")));
        }
        let mut rest = Reader(rest);
        let is_leaf = rest.take(1) == [LEAF];
        let count = rest.u16();
        let link = rest.u32();
        let mut page = Self::empty(id);
        if is_leaf {
            page.next = link;
        } else {
            page.children.push(link);
        }
        for _ in 0..count {
            page.keys.push(rest.bytes());
            if is_leaf {
                page.values.push(rest.bytes());
            } else {
                page.children.push(rest.u32());
            }
        }
        Ok(page)
    }
}

pub(crate) fn damaged(what: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

/// A key or a value: its length, then its bytes.
fn push(bytes: &mut Vec<u8>, text: &[u8]) {
    bytes.extend((text.len() as u16).to_le_bytes());
    bytes.extend(text);
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> &'a [u8] {
        let (front, rest) = self.0.split_at(n);
        self.0 = rest;
        front
    }
    fn u16(&mut self) -> u16 {
        u16::from_le_bytes(self.take(2).try_into().unwrap())
    }
    fn u32(&mut self) -> u32 {
        u32::from_le_bytes(self.take(4).try_into().unwrap())
    }
    fn bytes(&mut self) -> Vec<u8> {
        let n = self.u16();
        self.take(n.into()).to_vec()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leaf(records: &[(&str, &str)]) -> Page {
        let mut page = Page { id: 3, next: 7, ..Page::default() };
        records.iter().for_each(|(k, v)| page.put(k.as_bytes(), v.as_bytes()));
        page
    }
    fn inner(keys: &[&str], children: &[PageId]) -> Page {
        let keys = keys.iter().map(|k| k.as_bytes().to_vec()).collect();
        Page { id: 3, keys, children: children.to_vec(), ..Page::default() }
    }

    #[test]
    fn a_page_comes_back_from_its_bytes() {
        let pages = [
            leaf(&[]),
            leaf(&[("a", ""), ("", "empty key"), ("c", "\0\0")]),
            inner(&[], &[9]),
            inner(&["k", "p"], &[1, 2, 70_000]),
        ];
        for page in pages {
            let bytes = page.encode(64);
            assert_eq!(bytes.len(), 64);
            assert_eq!(Page::decode(3, &bytes).unwrap(), page);
        }
    }

    /// The layout, byte by byte: the page of the lab in the browser makes the same ones.
    #[test]
    fn the_layout() {
        let bytes = leaf(&[("17", "ana")]).encode(64);
        assert_eq!(bytes[4..20], [1, 1, 0, 7, 0, 0, 0, 2, 0, b'1', b'7', 3, 0, b'a', b'n', b'a']);
        let bytes = inner(&["17"], &[5, 6]).encode(64);
        assert_eq!(bytes[4..19], [2, 1, 0, 5, 0, 0, 0, 2, 0, b'1', b'7', 6, 0, 0, 0]);
    }

    /// Before: a page had no checksum. A torn page was read without an error, and
    /// its values stood under the wrong keys.
    #[test]
    fn a_torn_page_is_noticed() {
        let old = leaf(&[("a", "1"), ("b", "2"), ("c", "3")]).encode(64);
        let new = leaf(&[("a", "1"), ("aa", "new"), ("b", "2"), ("c", "3")]).encode(64);
        let same_from = (0..64).rfind(|&i| old[i] != new[i]).unwrap() + 1;
        for cut in 1..same_from {
            let torn = [&new[..cut], &old[cut..]].concat();
            let front_missing = [&old[..cut], &new[cut..]].concat();
            for bytes in [torn, front_missing] {
                let whole = bytes == old || bytes == new;
                assert_eq!(Page::decode(3, &bytes).is_ok(), whole, "cut at byte {cut}");
            }
        }
        assert!(Page::decode(3, &[0; 64]).is_err(), "a page that was never written");
    }

    #[test]
    fn a_leaf_gives_a_copy_up_and_an_inner_page_the_key_itself() {
        let mut left = leaf(&[("a", "1"), ("b", "2"), ("c", "3"), ("d", "4")]);
        let (up, right) = left.split(9);
        assert_eq!((up, left.keys.len(), right.keys.len()), (b"c".to_vec(), 2, 2));
        assert_eq!((left.next, right.id, right.next), (9, 9, 7));

        let mut left = inner(&["b", "c", "d"], &[1, 2, 3, 4]);
        let (up, right) = left.split(9);
        assert_eq!(up, b"c");
        assert_eq!((left.children.len(), right.children.len()), (2, 2));
        assert_eq!((left.keys, right.keys), (vec![b"b".to_vec()], vec![b"d".to_vec()]));
    }

    #[test]
    fn join_undoes_split() {
        let pages = [
            leaf(&[("a", "1"), ("b", "2"), ("c", "3")]),
            inner(&["b", "c", "d", "e"], &[1, 2, 3, 4, 5]),
        ];
        for page in pages {
            let mut left = page.clone();
            let (middle, right) = left.split(9);
            left.join(middle, right);
            assert_eq!(left, page);
        }
    }

    /// Cut in the middle of the entries, the right half would still be too big.
    #[test]
    fn both_halves_fit_when_the_long_records_are_at_the_end() {
        let page_size = 256;
        let long = "x".repeat(longest_record(page_size) - 2);
        let mut page = leaf(&[("a1", ""), ("a2", ""), ("a3", ""), ("a4", ""), ("a5", ""), ("a6", ""), ("a7", "")]);
        for key in ["b1", "b2", "b3", "b4"] {
            page.put(key.as_bytes(), long.as_bytes());
        }
        assert!(page.size() > page_size);
        let (_, right) = page.split(9);
        assert!(page.size() <= page_size && right.size() <= page_size);
        assert!(!page.keys.is_empty() && !right.keys.is_empty());
    }
}
