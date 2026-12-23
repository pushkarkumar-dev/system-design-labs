//! # v2 — A filter for every file, and one big merge
//!
//! Two answers to the pile of files in v1:
//!
//! - Every file gets a Bloom filter (`filter.rs`). It says "not in here" without
//!   a look at the disk, so a get skips nearly all files that cannot help.
//! - As soon as there are four files, they are merged into one. Old values and
//!   tombstones disappear there.
//!
//! The problem: every merge writes everything again. With a hundred times more
//! data in the store, the next merge has a hundred times more work.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::log::Log;
use crate::table::{work_of, Table};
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

    /// As in v1, with a filter. Then a look if there are enough files for a merge.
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
        if self.tables.len() >= self.options.merge_at {
            self.merge()?;
        }
        Ok(())
    }

    /// Merges all files into one.
    fn merge(&mut self) -> io::Result<()> {
        let mut merged = Memtable::new();
        for table in self.tables.iter().rev() {
            // From the oldest file to the newest, so the newer value stays.
            merged.extend(table.read_all()?);
        }
        // No older file is left, so there is nothing a tombstone has to hide.
        merged.retain(|_, value| !value.is_tombstone());

        let flushes = (1, self.tables[0].last);
        let table = Table::create(&self.dir, flushes, &merged, self.options)?;
        self.written += merged.len() as u64;
        for old in std::mem::replace(&mut self.tables, vec![table]) {
            old.remove()?; // after a crash in here, the next start removes the rest
        }
        Ok(())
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

/// v3 looks a key up in the same way.
pub(crate) fn look_up(memtable: &Memtable, tables: &[Table], key: &[u8]) -> io::Result<Option<Vec<u8>>> {
    if let Some(value) = memtable.get(key) {
        return Ok(value.live());
    }
    for table in tables {
        if !table.filter.may_contain(key) {
            continue;
        }
        if let Some(value) = table.find(key)? {
            return Ok(value.live());
        }
    }
    Ok(None)
}
