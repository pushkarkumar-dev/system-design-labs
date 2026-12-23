//! # v1 — A memtable, and sorted files
//!
//! ```text
//! put ──▶ log, then memtable ──(full)──▶ 3-3.sst   newest file
//!                                        2-2.sst
//! get ──▶ memtable, then the files ──▶   1-1.sst   oldest file
//! ```
//!
//! The memtable is sorted, so a full one is written out from its first key to
//! its last in one go. And in a sorted file, a get can jump to the right block.
//!
//! The log is still there: it holds what is in the memtable, for a restart.
//!
//! The problem: nobody knows which file has the key. A get asks one after the
//! other, and there are more files every day.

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
        // No filters yet. They come in v2.
        let options = Options { bits_per_key: 0, ..options };
        fs::create_dir_all(dir)?;
        let tables = Table::open_all(dir)?;
        let (log, records) = Log::open(dir, options.sync)?;
        let memtable = records.into_iter().collect();
        Ok(Self { dir: dir.into(), options, log, memtable, tables, written: 0 })
    }

    /// Writes the memtable into a new sorted file.
    pub fn flush(&mut self) -> io::Result<()> {
        if self.memtable.is_empty() {
            return Ok(());
        }
        let n = self.tables.first().map_or(1, |newest| newest.last + 1);
        let table = Table::create(&self.dir, (n, n), &self.memtable, self.options)?;
        self.written += self.memtable.len() as u64;
        self.tables.insert(0, table);
        // Only now: until the file is on the disk, the log is the only copy.
        self.memtable.clear();
        self.log.clear()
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
        if let Some(value) = self.memtable.get(key) {
            return Ok(value.live());
        }
        for table in &self.tables {
            if let Some(value) = table.find(key)? {
                return Ok(value.live());
            }
        }
        Ok(None)
    }

    fn files(&self) -> Vec<String> {
        self.tables.iter().map(Table::name).collect()
    }
    fn work(&self) -> Work {
        work_of(&self.tables, self.written)
    }
}
