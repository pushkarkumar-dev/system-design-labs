//! # The tree
//!
//! ```text
//!                 page 0:  30 │ 60
//!               ╱          │          ╲
//! page 1: 10 20  ──►  page 2: 30 40 50  ──►  page 3: 60 70
//! ```
//!
//! A search starts at the root and reads one page on each level. All records
//! are in the leaves. Each leaf knows the next one, so reading a range means:
//! go down once, then from leaf to leaf.
//!
//! This file is the same for all versions. A version only brings the first six
//! functions: where the pages are, and what has to happen before an insert is done.

use std::io;
use std::sync::Arc;

use crate::page::{longest_record, Key, Page, PageId, Value, ROOT};

/// A page to change. The one in the tree stays as it is until the commit.
pub(crate) fn copy(page: Arc<Page>) -> Page {
    Arc::unwrap_or_clone(page)
}

pub trait Tree {
    // ── What a version has to bring ─────────────────────────────────────────

    /// How many bytes a page has.
    fn page_size(&self) -> usize;
    /// How many pages there are, in use or not.
    fn page_count(&self) -> PageId;
    fn read(&self, id: PageId) -> io::Result<Arc<Page>>;
    /// The number of a page that nobody uses.
    fn new_page(&mut self) -> PageId;
    /// Page `page.id` is this one from now on. It counts when `commit` is through.
    fn change(&mut self, page: Page);
    /// All pages of this insert or delete are changed: keep them.
    fn commit(&mut self) -> io::Result<()>;

    // ── The tree ────────────────────────────────────────────────────────────

    /// A new tree is one empty leaf.
    fn plant(&mut self) -> io::Result<()> {
        assert!((48..=65_536).contains(&self.page_size()), "a page has 48 to 65,536 bytes");
        if self.page_count() > 0 {
            // Not a tree, or one with another page size? Better to know it now.
            return self.read(ROOT).map(|_| ());
        }
        let root = self.new_page();
        self.change(Page::empty(root));
        self.commit()
    }

    /// The leaf where a key belongs, and the pages above it, the root first.
    fn find(&self, key: &[u8]) -> io::Result<(Arc<Page>, Vec<Arc<Page>>)> {
        let mut above = Vec::new();
        let mut page = self.read(ROOT)?;
        while !page.is_leaf() {
            let child = page.child_for(key);
            above.push(page);
            page = self.read(child)?;
        }
        Ok((page, above))
    }

    fn get(&self, key: &[u8]) -> io::Result<Option<Value>> {
        let (leaf, _) = self.find(key)?;
        Ok(leaf.get(key).cloned())
    }

    /// Puts a record in, or gives a key a new value.
    fn insert(&mut self, key: &[u8], value: &[u8]) -> io::Result<()> {
        let (length, most) = (key.len() + value.len(), longest_record(self.page_size()));
        if length > most {
            let what = format!("a record can have {most} bytes here, and this one has {length}");
            return Err(io::Error::new(io::ErrorKind::InvalidInput, what));
        }

        let (leaf, mut above) = self.find(key)?;
        let mut page = copy(leaf);
        page.put(key, value);
        while page.size() > self.page_size() {
            let mut parent = match above.pop() {
                Some(parent) => copy(parent),
                None => {
                    // The root is full. It keeps its number, and its records
                    // move down. Only here does a tree get taller.
                    page.id = self.new_page();
                    Page::root_above(page.id)
                }
            };
            let new = self.new_page();
            let (middle, right) = page.split(new);
            parent.add_child(middle, right.id);
            self.change(page);
            self.change(right);
            page = parent;
        }
        self.change(page);
        self.commit()
    }

    /// Takes a record out. False: it was not there. The page stays where it is,
    /// even when nothing is left in it. v3 does better.
    fn delete(&mut self, key: &[u8]) -> io::Result<bool> {
        let (leaf, _) = self.find(key)?;
        let mut page = copy(leaf);
        if !page.remove(key) {
            return Ok(false);
        }
        self.change(page);
        self.commit()?;
        Ok(true)
    }

    /// All records with `from <= key <= to`, in order.
    fn range(&self, from: &[u8], to: &[u8]) -> io::Result<Vec<(Key, Value)>> {
        let mut found = Vec::new();
        let (mut leaf, _) = self.find(from)?;
        loop {
            for (key, value) in leaf.records() {
                if key[..] > *to {
                    return Ok(found);
                }
                if key[..] >= *from {
                    found.push((key.clone(), value.clone()));
                }
            }
            if leaf.next == ROOT {
                return Ok(found);
            }
            leaf = self.read(leaf.next)?;
        }
    }
}
