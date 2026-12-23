//! # LSM-tree key-value store
//!
//! A log is safe, but slow to search. Four versions, each in its own module,
//! each runs:
//!
//! - `v0` — the log alone. A get reads all of it.
//! - `v1` — new keys in memory, old ones in sorted files. A get reads one block
//!   of every file.
//! - `v2` — a Bloom filter for each file, and all files are merged into one.
//! - `v3` — only files of the same size are merged. The big old ones rest.
//!
//! Nothing is ever changed in place: the newest record of a key is its value.
//! That is why a delete writes something, too: a tombstone.
//!
//! The versions share the bytes of a record (`record`), the log (`log`), the
//! sorted file (`table`) and the filter (`filter`).

use std::collections::BTreeMap;
use std::fs::File;
use std::io;
use std::path::Path;

pub mod filter;
pub mod log;
pub mod record;
pub mod table;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

pub type Key = Vec<u8>;

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Live(Vec<u8>),
    /// The key was deleted. An older file may still hold a value for it, and
    /// this mark hides that value.
    Tombstone,
}

impl Value {
    /// What a get gives back.
    pub fn live(&self) -> Option<Vec<u8>> {
        match self {
            Value::Live(data) => Some(data.clone()),
            Value::Tombstone => None,
        }
    }

    pub fn is_tombstone(&self) -> bool {
        matches!(self, Value::Tombstone)
    }
}

/// The new keys, sorted, in memory.
pub type Memtable = BTreeMap<Key, Value>;

#[derive(Debug, Clone, Copy)]
pub struct Options {
    /// The memtable becomes a file as soon as it holds this many keys.
    pub memtable_keys: usize,
    /// This many files start a merge (v2, v3). At least 2.
    pub merge_at: usize,
    /// The size of a Bloom filter (v2, v3). 0 means no filter.
    pub bits_per_key: usize,
    /// `false`: nothing waits for the disk. A killed program still loses nothing,
    /// but a power cut can ruin the store. For tests and measurements.
    pub sync: bool,
}

impl Default for Options {
    fn default() -> Self {
        Self { memtable_keys: 1000, merge_at: 4, bits_per_key: 10, sync: true }
    }
}

/// What a store has done so far. The log is not counted in `records_written`:
/// every version writes each record there once.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Work {
    /// Files that the gets had to look into.
    pub files_opened: u64,
    pub records_read: u64,
    /// Records written into sorted files.
    pub records_written: u64,
}

/// What every version can do, so the same input can run through all of them.
pub trait Store: Send {
    /// Ok means: the record is safe. An error means "unknown", because the
    /// record may be in the log or not. A get after a restart knows.
    fn write(&mut self, key: &[u8], value: Value) -> io::Result<()>;
    fn get(&self, key: &[u8]) -> io::Result<Option<Vec<u8>>>;

    fn put(&mut self, key: &[u8], value: &[u8]) -> io::Result<()> {
        self.write(key, Value::Live(value.to_vec()))
    }
    fn delete(&mut self, key: &[u8]) -> io::Result<()> {
        self.write(key, Value::Tombstone)
    }

    /// The names of the sorted files, newest first.
    fn files(&self) -> Vec<String>;
    fn work(&self) -> Work;
}

/// Opens version 0, 1, 2 or 3 in a folder.
pub fn open(version: usize, dir: &Path, options: Options) -> io::Result<Box<dyn Store>> {
    Ok(match version {
        0 => Box::new(v0::Lsm::open(dir, options)?),
        1 => Box::new(v1::Lsm::open(dir, options)?),
        2 => Box::new(v2::Lsm::open(dir, options)?),
        3 => Box::new(v3::Lsm::open(dir, options)?),
        _ => return Err(io::Error::other("there are only the versions 0 to 3")),
    })
}

/// FNV-1a with a seed, and a last stir so that every bit counts. The hash of the
/// standard library may change with the next Rust, and these numbers go into files.
pub(crate) fn hash(bytes: &[u8], seed: u32) -> u32 {
    let mut h = 0x811c_9dc5 ^ seed.wrapping_mul(0x9e37_79b9);
    for byte in bytes {
        h = (h ^ u32::from(*byte)).wrapping_mul(0x0100_0193);
    }
    h = (h ^ (h >> 16)).wrapping_mul(0x85eb_ca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2_ae35);
    h ^ (h >> 16)
}

/// fsync a folder. The bytes of a new file can be on the disk while its name is
/// not, and then a power cut takes the whole file.
pub(crate) fn sync_dir(dir: &Path) -> io::Result<()> {
    // Windows cannot open a folder as a file, and does not need this step.
    if cfg!(unix) {
        File::open(dir)?.sync_all()?;
    }
    Ok(())
}

pub(crate) fn damaged(what: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}
