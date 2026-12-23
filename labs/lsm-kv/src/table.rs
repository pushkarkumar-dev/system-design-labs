//! A sorted file: the records of a memtable in the order of their keys. It is
//! written once and never changed.
//!
//! ```text
//! the records, in blocks of 16 │ index │ filter │ footer
//! ```
//!
//! - index: for every block its first key, and where it starts
//! - filter: a Bloom filter over all the keys (v1 leaves it empty)
//! - footer: where the index starts
//!
//! Index, filter and footer are records too (`record.rs`), so there is one
//! format and one checksum for everything. A restart reads only this end of the
//! file and keeps it in memory.
//!
//! The name says which flushes are inside. `3-3.sst` is the third memtable, and
//! `1-4.sst` was merged from the first four. So the names say which file is
//! newer, and which files are leftovers of a merge.

use std::cell::Cell;
use std::cmp::Reverse;
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use crate::filter::Filter;
use crate::{damaged, record, sync_dir, Key, Memtable, Options, Value, Work};

/// A get reads one block of a file, and not all of it.
const BLOCK: usize = 16;

/// The footer is a record without a key. Its value is a position, 8 bytes.
const FOOTER: u64 = record::HEAD as u64 + 8;

pub struct Table {
    /// The oldest and the newest flush in this file.
    pub first: u64,
    pub last: u64,
    pub filter: Filter,
    /// The first key of every block, and where the block starts.
    index: Vec<(Key, u64)>,
    /// Where the records end.
    end: u64,
    path: PathBuf,
    read: Cell<Work>,
}

impl Table {
    /// Writes the file. When this returns, it is on the disk.
    pub fn create(dir: &Path, (first, last): (u64, u64), records: &Memtable, options: Options) -> io::Result<Self> {
        let mut filter = Filter::new(records.len(), options.bits_per_key);
        let mut index = Vec::new();
        let mut bytes = Vec::new();
        for (i, (key, value)) in records.iter().enumerate() {
            if i % BLOCK == 0 {
                index.push((key.clone(), bytes.len() as u64));
            }
            filter.insert(key);
            bytes.extend(record::encode(key, value)?);
        }

        let end = bytes.len() as u64;
        for (key, start) in &index {
            bytes.extend(record::encode(key, &position(*start))?);
        }
        bytes.extend(record::encode(b"", &Value::Live(filter.bits.clone()))?);
        bytes.extend(record::encode(b"", &position(end))?);

        // The file gets its name last, when all of it is on the disk. So a crash
        // never leaves half a file under a name that counts.
        let path = dir.join(format!("{first}-{last}.sst"));
        let unfinished = path.with_extension("new");
        let mut file = File::create(&unfinished)?;
        file.write_all(&bytes)?;
        if options.sync {
            file.sync_all()?;
        }
        fs::rename(&unfinished, &path)?;
        if options.sync {
            sync_dir(dir)?;
        }
        Ok(Self { first, last, filter, index, end, path, read: Cell::default() })
    }

    /// Reads the end of a file: index, filter and footer.
    fn open(path: &Path, (first, last): (u64, u64)) -> io::Result<Self> {
        let footer = fs::metadata(path)?.len().saturating_sub(FOOTER);
        let end = read(path, footer, footer + FOOTER)?.first().and_then(as_position);
        let end = end.ok_or_else(|| damaged(format!("{} has no footer", path.display())))?;

        let mut tail = read(path, end, footer)?;
        let bits = tail.pop().and_then(|(_, value)| value.live()).unwrap_or_default();
        let index = tail.iter().filter_map(|r| Some((r.0.clone(), as_position(r)?))).collect();
        Ok(Self { first, last, filter: Filter { bits }, index, end, path: path.into(), read: Cell::default() })
    }

    /// The sorted files of a folder, newest first. A crash can leave two kinds of
    /// leftovers: a file that was not finished, and files that were merged into
    /// another one but not deleted yet. Both go.
    pub fn open_all(dir: &Path) -> io::Result<Vec<Self>> {
        let mut names = Vec::new();
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            if path.extension().is_some_and(|e| e == "new") {
                fs::remove_file(&path)?;
            }
            names.extend(flushes_in(&path).map(|flushes| (flushes, path)));
        }
        names.sort_by_key(|((first, last), _)| (Reverse(*last), *first));

        let mut tables: Vec<Self> = Vec::new();
        for ((first, last), path) in names {
            match tables.last() {
                Some(newer) if newer.first <= first => {
                    fs::remove_file(path)?; // all of it is inside the newer file
                    continue;
                }
                Some(newer) if newer.first != last + 1 => return Err(missing(last + 1, newer.first - 1)),
                _ => tables.push(Self::open(&path, (first, last))?),
            }
        }
        match tables.last() {
            Some(oldest) if oldest.first > 1 => Err(missing(1, oldest.first - 1)),
            _ => Ok(tables),
        }
    }

    /// Looks for a key. The index says which block it has to be in, so this reads
    /// one block and not the whole file.
    pub fn find(&self, key: &[u8]) -> io::Result<Option<Value>> {
        let after = self.index.partition_point(|(first, _)| first.as_slice() <= key);
        let block = self.read_block(after.saturating_sub(1))?;
        let hit = block.into_iter().find(|(k, _)| k == key);
        Ok(hit.map(|(_, value)| value))
    }

    fn read_block(&self, i: usize) -> io::Result<Vec<(Key, Value)>> {
        let start = |i: usize| self.index.get(i).map_or(self.end, |(_, start)| *start);
        let records = read(&self.path, start(i), start(i + 1))?;
        let mut work = self.read.get();
        work.files_opened += 1;
        work.records_read += records.len() as u64;
        self.read.set(work);
        Ok(records)
    }

    pub fn read_all(&self) -> io::Result<Vec<(Key, Value)>> {
        read(&self.path, 0, self.end)
    }

    pub fn remove(self) -> io::Result<()> {
        fs::remove_file(self.path)
    }

    /// How many flushes are inside.
    pub fn flushes(&self) -> u64 {
        self.last - self.first + 1
    }

    pub fn name(&self) -> String {
        format!("{}-{}.sst", self.first, self.last)
    }
}

/// What the gets have read from these files.
pub fn work_of(tables: &[Table], records_written: u64) -> Work {
    let mut sum = Work { records_written, ..Work::default() };
    for table in tables {
        sum.files_opened += table.read.get().files_opened;
        sum.records_read += table.read.get().records_read;
    }
    sum
}

/// The records between two positions of a file. Fails if one of them is damaged.
fn read(path: &Path, from: u64, to: u64) -> io::Result<Vec<(Key, Value)>> {
    let mut bytes = vec![0; to.saturating_sub(from) as usize];
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(from))?;
    file.read_exact(&mut bytes)?;
    let (records, good) = record::decode_all(&bytes);
    if good < bytes.len() {
        return Err(damaged(format!("{} is damaged at byte {}", path.display(), from + good as u64)));
    }
    Ok(records)
}

fn position(at: u64) -> Value {
    Value::Live(at.to_le_bytes().to_vec())
}

fn as_position((_, value): &(Key, Value)) -> Option<u64> {
    Some(u64::from_le_bytes(value.live()?.try_into().ok()?))
}

/// `1-4.sst` holds the flushes 1 to 4.
fn flushes_in(path: &Path) -> Option<(u64, u64)> {
    let name = path.file_name()?.to_str()?.strip_suffix(".sst")?;
    let (first, last) = name.split_once('-')?;
    Some((first.parse().ok()?, last.parse().ok()?))
}

fn missing(first: u64, last: u64) -> io::Error {
    damaged(format!("the file with the flushes {first} to {last} is missing"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn bits(bits_per_key: usize) -> Options {
        Options { bits_per_key, sync: false, ..Options::default() }
    }
    fn records(keys: std::ops::Range<u32>) -> Memtable {
        keys.map(|i| (format!("{i:03}").into_bytes(), Value::Live(format!("v{i}").into_bytes()))).collect()
    }
    fn names(tables: &[Table]) -> Vec<String> {
        tables.iter().map(Table::name).collect()
    }

    #[test]
    fn a_get_reads_one_block() {
        let dir = tempdir().unwrap();
        let table = Table::create(dir.path(), (1, 1), &records(0..100), bits(0)).unwrap();
        assert_eq!(table.find(b"050").unwrap(), Some(Value::Live(b"v50".to_vec())));
        assert_eq!(table.find(b"0505").unwrap(), None);
        assert_eq!(work_of(&[table], 0), Work { files_opened: 2, records_read: 32, records_written: 0 });
    }

    #[test]
    fn a_restart_finds_every_key_again() {
        // 100 keys make 1,000 bits, and that is not a multiple of 64. This lab
        // once lost 99 of 100 keys here.
        for keys in [0, 1, 4, 16, 17, 100] {
            let dir = tempdir().unwrap();
            let written = Table::create(dir.path(), (1, 1), &records(0..keys), bits(10)).unwrap();
            let tables = Table::open_all(dir.path()).unwrap();
            assert_eq!(tables[0].filter, written.filter);
            for (key, value) in records(0..keys) {
                assert!(tables[0].filter.may_contain(&key), "{keys} keys");
                assert_eq!(tables[0].find(&key).unwrap(), Some(value));
            }
            assert_eq!(tables[0].find(b"nobody").unwrap(), None);
            assert_eq!(tables[0].read_all().unwrap().len(), keys as usize);
        }
    }

    #[test]
    fn a_damaged_file_gives_an_error_and_never_a_wrong_answer() {
        let dir = tempdir().unwrap();
        let table = Table::create(dir.path(), (1, 1), &records(0..20), bits(10)).unwrap();
        let bytes = fs::read(&table.path).unwrap();
        for i in 0..bytes.len() {
            let mut hurt = bytes.clone();
            hurt[i] ^= 4;
            fs::write(&table.path, &hurt).unwrap();
            let all = Table::open_all(dir.path()).and_then(|tables| tables[0].read_all());
            assert_eq!(all.unwrap_err().kind(), io::ErrorKind::InvalidData, "byte {i}");
        }
        for len in 0..bytes.len() {
            fs::write(&table.path, &bytes[..len]).unwrap();
            assert!(Table::open_all(dir.path()).is_err(), "cut after {len} bytes");
        }
    }

    #[test]
    fn leftovers_of_a_crash_are_removed() {
        let dir = tempdir().unwrap();
        for i in 1..=5 {
            Table::create(dir.path(), (i, i), &records(0..3), bits(0)).unwrap();
        }
        Table::create(dir.path(), (1, 4), &records(0..3), bits(0)).unwrap();
        fs::write(dir.path().join("6-6.new"), b"half a fi").unwrap();
        assert_eq!(names(&Table::open_all(dir.path()).unwrap()), ["5-5.sst", "1-4.sst"]);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn a_missing_file_is_noticed() {
        let dir = tempdir().unwrap();
        for flushes in [(1, 4), (5, 5), (6, 6)] {
            Table::create(dir.path(), flushes, &records(0..3), bits(0)).unwrap();
        }
        fs::remove_file(dir.path().join("5-5.sst")).unwrap();
        assert!(Table::open_all(dir.path()).err().unwrap().to_string().contains("5 to 5 is missing"));
        fs::remove_file(dir.path().join("1-4.sst")).unwrap();
        assert!(Table::open_all(dir.path()).err().unwrap().to_string().contains("1 to 5 is missing"));
    }
}
