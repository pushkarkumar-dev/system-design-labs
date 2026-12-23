//! # v3 — Merge files of the same size only
//!
//! ```text
//! 22-22.sst  21-21.sst     from one memtable each
//! 17-20.sst                from four
//! 1-16.sst                 from sixteen
//! ```
//!
//! Four files from one memtable each become one file with four memtables in it.
//! Four of those become one with sixteen, and so on. The big old files rest, so a
//! record is not written again with every merge, but only when its file moves up
//! one size.
//!
//! What it costs: a few more files for a get, but the filters skip most of them.
//! And a tombstone has to live longer. An older file that is not in the merge may
//! still hold the key, and without the tombstone it would come back.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::log::Log;
use crate::table::{work_of, Table};
use crate::v2::look_up;
use crate::{Memtable, Options, Store, Value, Work};

pub struct Lsm {
    dir: PathBuf,
    options: Options,
    log: Log,
    memtable: Memtable,
    /// Newest first.
    tables: Vec<Table>,
    written: u64,
}

impl Lsm {
    pub fn open(dir: &Path, options: Options) -> io::Result<Self> {
        // One file is nothing to merge.
        let options = Options { merge_at: options.merge_at.max(2), ..options };
        fs::create_dir_all(dir)?;
        let tables = Table::open_all(dir)?;
        let (log, records) = Log::open(dir, options.sync)?;
        let memtable = records.into_iter().collect();
        Ok(Self { dir: dir.into(), options, log, memtable, tables, written: 0 })
    }

    /// As in v2, but a merge can make a group of bigger files complete, and then
    /// that one is merged too.
    pub fn flush(&mut self) -> io::Result<()> {
        if self.memtable.is_empty() {
            return Ok(());
        }
        let n = self.tables.first().map_or(1, |newest| newest.last + 1);
        let table = Table::create(&self.dir, (n, n), &self.memtable, self.options)?;
        self.written += self.memtable.len() as u64;
        self.tables.insert(0, table);
        self.memtable.clear();
        self.log.clear()?;
        while self.same_size() >= self.options.merge_at {
            self.merge(self.same_size())?;
        }
        Ok(())
    }

    /// How many files, from the newest on, are not bigger than the newest one.
    /// The size is counted in memtables.
    fn same_size(&self) -> usize {
        let size = self.tables[0].flushes();
        self.tables.iter().take_while(|t| t.flushes() <= size).count()
    }

    /// Merges the `count` newest files into one.
    fn merge(&mut self, count: usize) -> io::Result<()> {
        let group = &self.tables[..count];
        let mut merged = Memtable::new();
        for table in group.iter().rev() {
            merged.extend(table.read_all()?);
        }
        // An older file may still hold a key that was deleted.
        if count == self.tables.len() {
            merged.retain(|_, value| !value.is_tombstone());
        }

        let flushes = (group[count - 1].first, group[0].last);
        let table = Table::create(&self.dir, flushes, &merged, self.options)?;
        self.written += merged.len() as u64;
        for old in self.tables.splice(..count, [table]) {
            old.remove()?;
        }
        Ok(())
    }
}

impl Lsm {
    /// After a failed write the store takes nothing more until it is opened again.
    pub fn has_failed(&self) -> bool {
        self.log.has_failed()
    }
}

impl Store for Lsm {
    fn write(&mut self, key: &[u8], value: Value) -> io::Result<()> {
        self.log.append(key, &value)?;
        self.memtable.insert(key.to_vec(), value);
        if self.memtable.len() >= self.options.memtable_keys {
            self.flush()?;
        }
        Ok(())
    }

    fn get(&self, key: &[u8]) -> io::Result<Option<Vec<u8>>> {
        look_up(&self.memtable, &self.tables, key)
    }

    fn files(&self) -> Vec<String> {
        self.tables.iter().map(Table::name).collect()
    }
    fn work(&self) -> Work {
        work_of(&self.tables, self.written)
    }
}
