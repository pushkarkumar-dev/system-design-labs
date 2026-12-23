//! # v0 — The log alone
//!
//! A log is already a database: the last record of a key is its value. A put
//! goes to the end, and a crash takes nothing away.
//!
//! The problem: the records lie in the order in which they came. A get has to
//! read all of them, and with twice as many records it takes twice as long.

use std::cell::Cell;
use std::fs;
use std::io;
use std::path::Path;

use crate::log::Log;
use crate::{Options, Store, Value, Work};

pub struct Lsm {
    log: Log,
    read: Cell<Work>,
}

impl Lsm {
    pub fn open(dir: &Path, options: Options) -> io::Result<Self> {
        fs::create_dir_all(dir)?;
        let (log, _) = Log::open(dir, options.sync)?;
        Ok(Self { log, read: Cell::default() })
    }
}

impl Store for Lsm {
    fn write(&mut self, key: &[u8], value: Value) -> io::Result<()> {
        self.log.append(key, &value)
    }

    fn get(&self, key: &[u8]) -> io::Result<Option<Vec<u8>>> {
        let records = self.log.read()?;
        self.count(records.len());

        let mut newest = None;
        for (k, value) in &records {
            if k == key {
                // Go on: a newer one may follow.
                newest = Some(value);
            }
        }
        Ok(newest.and_then(Value::live))
    }

    fn files(&self) -> Vec<String> {
        Vec::new()
    }
    fn work(&self) -> Work {
        self.read.get()
    }
}

impl Lsm {
    fn count(&self, records: usize) {
        let mut work = self.read.get();
        work.files_opened += 1;
        work.records_read += records as u64;
        self.read.set(work);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn the_newest_record_wins_and_every_get_reads_all_of_them() {
        let dir = tempdir().unwrap();
        let mut lsm = Lsm::open(dir.path(), Options::default()).unwrap();
        lsm.put(b"ana", b"1").unwrap();
        lsm.put(b"ben", b"2").unwrap();
        lsm.put(b"ana", b"3").unwrap();
        lsm.delete(b"ben").unwrap();
        drop(lsm);

        let lsm = Lsm::open(dir.path(), Options::default()).unwrap();
        assert_eq!(lsm.get(b"ana").unwrap(), Some(b"3".to_vec()));
        assert_eq!(lsm.get(b"ben").unwrap(), None);
        assert_eq!(lsm.get(b"cem").unwrap(), None);
        assert_eq!(lsm.work().records_read, 12);
    }
}
