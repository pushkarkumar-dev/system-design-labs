//! # v2: first the log, then the pages
//!
//! All new pages of an insert go into a second file first, the log, with one
//! checksum over all of them. Only then the pages in the tree are written. When
//! the power fails, there are two cases:
//!
//! - The log is whole. The tree may be half written, so opening it writes all
//!   pages of the log again.
//! - The log is not whole. Then no page of the tree was touched, and the log is
//!   ignored.
//!
//! So the tree has the insert or it does not. It never has half of it.
//!
//! ```text
//! bytes   4          4       and for each page: 4        page size
//!         checksum │ pages │                    number │ page
//! ```
//!
//! What is left: a delete leaves empty pages behind, and nobody uses them again.
//! The file only grows.

use std::io;
use std::path::Path;
use std::sync::Arc;

use crate::disk::{self, Disk};
use crate::page::{Page, PageId};
use crate::tree::Tree;
use crate::v1::{self, place};

pub struct BTree {
    file: v1::BTree,
    log: Box<dyn Disk>,
}

impl BTree {
    /// The log of `data.db` is `data.wal`.
    pub fn open(path: &Path, page_size: usize) -> io::Result<Self> {
        let log = path.with_extension("wal");
        if log == path {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "the tree has the name of its log"));
        }
        Self::on(disk::open(path)?, disk::open(&log)?, page_size)
    }

    pub fn on(mut file: Box<dyn Disk>, mut log: Box<dyn Disk>, page_size: usize) -> io::Result<Self> {
        recover(&mut *file, &mut *log, page_size)?;
        let mut tree = Self { file: v1::BTree::pages(file, page_size)?, log };
        tree.plant()?;
        Ok(tree)
    }

    /// All changed pages in one piece, with one checksum.
    fn pack(&self) -> Vec<u8> {
        let mut log = vec![0; 4]; // the checksum, when the rest is there
        log.extend((self.file.changed.len() as u32).to_le_bytes());
        for page in &self.file.changed {
            log.extend(page.id.to_le_bytes());
            log.extend(page.encode(self.page_size()));
        }
        let checksum = crc32fast::hash(&log[4..]);
        log[..4].copy_from_slice(&checksum.to_le_bytes());
        log
    }
}

/// Writes the pages of a whole log again. They may be in the tree already, and
/// then it does no harm.
fn recover(file: &mut dyn Disk, log: &mut dyn Disk, page_size: usize) -> io::Result<()> {
    let mut bytes = vec![0; log.size()? as usize];
    log.read_at(0, &mut bytes)?;
    let Some(pages) = whole(&bytes, page_size) else {
        return Ok(());
    };
    // When only the program was killed, the log may be in memory and not yet on
    // the disk. The power can still fail while the pages are written.
    log.sync()?;
    for entry in pages.chunks(4 + page_size) {
        let (id, page) = entry.split_at(4);
        let id = PageId::from_le_bytes(id.try_into().unwrap());
        file.write_at(place(id, page_size), page)?;
    }
    file.sync()?;
    log.set_size(0)
}

/// The pages in a log, if all of them are there.
fn whole(log: &[u8], page_size: usize) -> Option<&[u8]> {
    let count = u32::from_le_bytes(log.get(4..8)?.try_into().unwrap()) as usize;
    let end = count.checked_mul(4 + page_size)?.checked_add(8)?;
    let checksum = crc32fast::hash(log.get(4..end)?);
    (log[..4] == checksum.to_le_bytes()).then(|| &log[8..end])
}

impl Tree for BTree {
    fn commit(&mut self) -> io::Result<()> {
        let change = self.pack();
        self.log.write_at(0, &change)?;
        self.log.sync()?; // from here on, a power cut cannot take the insert
        self.file.write_pages()?;
        self.file.sync()?; // from here on, the log is not needed
        self.log.set_size(0)?;
        self.file.changed.clear();
        Ok(())
    }

    // The rest is as in v1.

    fn page_size(&self) -> usize {
        self.file.page_size()
    }

    fn page_count(&self) -> PageId {
        self.file.page_count()
    }

    fn read(&self, id: PageId) -> io::Result<Arc<Page>> {
        self.file.read(id)
    }

    fn new_page(&mut self) -> PageId {
        self.file.new_page()
    }

    fn change(&mut self, page: Page) {
        self.file.change(page);
    }
}
