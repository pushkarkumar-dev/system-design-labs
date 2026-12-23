//! # v0: the pages are in memory
//!
//! Page 5 is `pages[5]`. That is fast, and the shortest way to a real tree.
//!
//! What is left: the program stops, and everything is gone.

use std::io;
use std::sync::Arc;

use crate::page::{Page, PageId};
use crate::tree::Tree;

pub struct BTree {
    pages: Vec<Arc<Page>>,
    page_size: usize,
}

impl BTree {
    pub fn new(page_size: usize) -> Self {
        let mut tree = Self { pages: Vec::new(), page_size };
        tree.plant().expect("memory has no write errors");
        tree
    }
}

impl Tree for BTree {
    fn page_size(&self) -> usize {
        self.page_size
    }

    fn page_count(&self) -> PageId {
        self.pages.len() as PageId
    }

    fn read(&self, id: PageId) -> io::Result<Arc<Page>> {
        Ok(self.pages[id as usize].clone())
    }

    fn new_page(&mut self) -> PageId {
        self.pages.push(Arc::default());
        self.page_count() - 1
    }

    fn change(&mut self, page: Page) {
        let id = page.id as usize;
        self.pages[id] = Arc::new(page);
    }

    fn commit(&mut self) -> io::Result<()> {
        Ok(())
    }
}
