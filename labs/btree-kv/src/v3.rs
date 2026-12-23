//! # v3: a page that is left over is used again
//!
//! After a delete, a page that is less than half full moves in with a neighbour,
//! if both fit into one page. The other page is free then, and the next split
//! takes it, so that the file does not get longer.
//!
//! No list on the disk says which pages are free. Opening the tree reads all of
//! it once: a page that nothing points to is free.

use std::io;
use std::path::Path;
use std::sync::Arc;

use crate::check::check;
use crate::disk::Disk;
use crate::page::{Page, PageId, ROOT};
use crate::tree::{copy, Tree};
use crate::v2;

pub struct BTree {
    tree: v2::BTree,
    free: Vec<PageId>,
}

impl BTree {
    pub fn open(path: &Path, page_size: usize) -> io::Result<Self> {
        Self::with_free_pages(v2::BTree::open(path, page_size)?)
    }

    pub fn on(file: Box<dyn Disk>, log: Box<dyn Disk>, page_size: usize) -> io::Result<Self> {
        Self::with_free_pages(v2::BTree::on(file, log, page_size)?)
    }

    fn with_free_pages(tree: v2::BTree) -> io::Result<Self> {
        let used = check(&tree)?.pages;
        // `new_page` takes them from the end, so the smallest number goes last.
        let all = (0..tree.page_count()).rev();
        let free = all.filter(|id| !used.contains(id));
        Ok(Self { free: free.collect(), tree })
    }

    pub fn free_pages(&self) -> &[PageId] {
        &self.free
    }

    /// `page` and one of its neighbours in one page, if they fit. And the place of
    /// the key between the two in their parent.
    fn with_neighbour(&self, page: &Page, parent: &Page) -> io::Result<Option<(Page, usize)>> {
        let here = parent.children.iter().position(|id| *id == page.id).unwrap();
        let read = |i: usize| self.read(parent.children[i]).map(copy);
        if here > 0 {
            let mut left = read(here - 1)?;
            left.join(parent.keys[here - 1].clone(), page.clone());
            if left.size() <= self.page_size() {
                return Ok(Some((left, here - 1)));
            }
        }
        if here < parent.keys.len() {
            let mut left = page.clone();
            left.join(parent.keys[here].clone(), read(here + 1)?);
            if left.size() <= self.page_size() {
                return Ok(Some((left, here)));
            }
        }
        Ok(None)
    }
}

impl Tree for BTree {
    fn new_page(&mut self) -> PageId {
        match self.free.pop() {
            Some(id) => id,
            None => self.tree.new_page(),
        }
    }

    fn delete(&mut self, key: &[u8]) -> io::Result<bool> {
        let (leaf, mut above) = self.find(key)?;
        let mut page = copy(leaf);
        if !page.remove(key) {
            return Ok(false);
        }

        let (mut changed, mut free) = (Vec::new(), Vec::new());
        while page.size() < self.page_size() / 2 {
            let Some(parent) = above.pop() else { break };
            let mut parent = copy(parent);
            let joined = self.with_neighbour(&page, &parent)?;
            let Some((both, i)) = joined else { break };
            free.push(parent.remove_child(i));
            changed.push(both);
            page = parent;
        }
        if page.children.len() == 1 && page.id == ROOT {
            // The root shows only one way. So the page there becomes the root.
            // Only here does a tree get lower.
            page = changed.pop().unwrap();
            free.push(page.id);
            page.id = ROOT;
        }

        changed.into_iter().for_each(|page| self.change(page));
        self.change(page);
        self.commit()?;
        self.free.extend(free);
        Ok(true)
    }

    // The rest is as in v2.

    fn page_size(&self) -> usize {
        self.tree.page_size()
    }

    fn page_count(&self) -> PageId {
        self.tree.page_count()
    }

    fn read(&self, id: PageId) -> io::Result<Arc<Page>> {
        self.tree.read(id)
    }

    fn change(&mut self, page: Page) {
        self.tree.change(page);
    }

    fn commit(&mut self) -> io::Result<()> {
        self.tree.commit()
    }
}
