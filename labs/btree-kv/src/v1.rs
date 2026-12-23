//! # v1: the pages are in a file
//!
//! Page 5 begins at byte 5 × page size. The tree is still there after a restart.
//!
//! What is left: a split changes three pages or more, and they are written one
//! after the other. When the power fails in between, some of them are new and
//! some are old. Then records are gone that were in the tree for a long time.

use std::io;
use std::path::Path;
use std::sync::Arc;

use crate::disk::{self, Disk};
use crate::page::{damaged, Page, PageId};
use crate::tree::Tree;

pub struct BTree {
    file: Box<dyn Disk>,
    page_size: usize,
    count: PageId,
    /// The pages of this insert, until all of them are safe.
    pub(crate) changed: Vec<Page>,
}

impl BTree {
    /// Opens a tree, or makes a new one. Always with the page size it was made with.
    pub fn open(path: &Path, page_size: usize) -> io::Result<Self> {
        Self::on(disk::open(path)?, page_size)
    }

    pub fn on(file: Box<dyn Disk>, page_size: usize) -> io::Result<Self> {
        let mut tree = Self::pages(file, page_size)?;
        tree.plant()?;
        Ok(tree)
    }

    /// Only the file and its pages. There may be no tree in it yet.
    pub(crate) fn pages(file: Box<dyn Disk>, page_size: usize) -> io::Result<Self> {
        let count = file.size()?.div_ceil(page_size as u64) as PageId;
        Ok(Self { file, page_size, count, changed: Vec::new() })
    }

    pub(crate) fn write_pages(&mut self) -> io::Result<()> {
        for page in &self.changed {
            let bytes = page.encode(self.page_size);
            let place = place(page.id, self.page_size);
            self.file.write_at(place, &bytes)?;
        }
        Ok(())
    }

    pub(crate) fn sync(&mut self) -> io::Result<()> {
        self.file.sync()
    }
}

/// Where a page begins in the file.
pub(crate) fn place(id: PageId, page_size: usize) -> u64 {
    id as u64 * page_size as u64
}

impl Tree for BTree {
    fn page_size(&self) -> usize {
        self.page_size
    }

    fn page_count(&self) -> PageId {
        self.count
    }

    fn read(&self, id: PageId) -> io::Result<Arc<Page>> {
        // An insert reads first and changes later. So these pages are from an
        // earlier one that did not get through, and nobody knows what is in the file.
        if !self.changed.is_empty() {
            return Err(crate::failed_before());
        }
        let mut bytes = vec![0; self.page_size];
        let place = place(id, self.page_size);
        self.file.read_at(place, &mut bytes).map_err(|e| match e.kind() {
            io::ErrorKind::UnexpectedEof => damaged(format!("page {id} is not in the file")),
            _ => e,
        })?;
        Ok(Arc::new(Page::decode(id, &bytes)?))
    }

    fn new_page(&mut self) -> PageId {
        self.count += 1;
        self.count - 1
    }

    fn change(&mut self, page: Page) {
        self.changed.push(page);
    }

    fn commit(&mut self) -> io::Result<()> {
        self.write_pages()?;
        self.sync()?;
        self.changed.clear();
        Ok(())
    }
}
