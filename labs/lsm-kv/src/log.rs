//! The write-ahead log, as small as it can be. The lab before this one is about
//! nothing else, and it explains why each step is there. Like v1 there, this log
//! ends at the first record that is not whole, also if a disk has damaged it later.

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

use crate::{record, sync_dir, Key, Value};

pub struct Log {
    file: File,
    sync: bool,
    failed: bool,
}

impl Log {
    /// Opens the log in `dir`. Gives back its records, oldest first.
    pub fn open(dir: &Path, sync: bool) -> io::Result<(Self, Vec<(Key, Value)>)> {
        let mut file =
            OpenOptions::new().read(true).write(true).create(true).truncate(false).open(dir.join("log"))?;
        if sync {
            sync_dir(dir)?;
        }

        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)?;
        let (records, good) = record::decode_all(&bytes);
        // A crash can leave half a record at the end. It goes, or the next
        // record would land behind it, and no restart would find that one.
        file.set_len(good as u64)?;
        let log = Self { file, sync, failed: false };
        log.sync()?;
        Ok((log, records))
    }

    /// When this returns, the record is on the disk.
    pub fn append(&mut self, key: &[u8], value: &Value) -> io::Result<()> {
        let record = record::encode(key, value)?;
        if self.failed {
            return Err(io::Error::other("an earlier write failed: open the store again"));
        }
        // After an error nobody knows how much of the record is in the file.
        self.failed = true;
        self.file.seek(SeekFrom::End(0))?;
        self.file.write_all(&record)?;
        self.sync()?;
        self.failed = false;
        Ok(())
    }

    /// All records are in a sorted file now, so the log starts again.
    pub fn clear(&mut self) -> io::Result<()> {
        self.failed = true;
        self.file.set_len(0)?;
        self.sync()?;
        self.failed = false;
        Ok(())
    }

    pub fn has_failed(&self) -> bool {
        self.failed
    }

    /// Waits until the bytes are on the disk.
    fn sync(&self) -> io::Result<()> {
        if self.sync {
            self.file.sync_all()?;
        }
        Ok(())
    }

    /// Reads the whole log from the start.
    pub fn read(&self) -> io::Result<Vec<(Key, Value)>> {
        let mut bytes = Vec::new();
        let mut file = &self.file;
        file.seek(SeekFrom::Start(0))?;
        file.read_to_end(&mut bytes)?;
        Ok(record::decode_all(&bytes).0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn keys(records: &[(Key, Value)]) -> Vec<String> {
        records.iter().map(|(key, _)| String::from_utf8(key.clone()).unwrap()).collect()
    }
    fn live(text: &str) -> Value {
        Value::Live(text.as_bytes().to_vec())
    }

    #[test]
    fn a_torn_record_is_cut_off_and_the_next_one_is_found_again() {
        let dir = tempdir().unwrap();
        let (mut log, _) = Log::open(dir.path(), true).unwrap();
        log.append(b"ana", &live("1")).unwrap();
        log.append(b"ben", &live("2")).unwrap();
        drop(log);
        let path = dir.path().join("log");
        let bytes = fs::read(&path).unwrap();
        fs::write(&path, &bytes[..bytes.len() - 3]).unwrap(); // the power failed here

        let (mut log, records) = Log::open(dir.path(), true).unwrap();
        assert_eq!(keys(&records), ["ana"]);
        log.append(b"cem", &live("3")).unwrap();
        assert_eq!(keys(&log.read().unwrap()), ["ana", "cem"]);
        let (_, records) = Log::open(dir.path(), true).unwrap();
        assert_eq!(keys(&records), ["ana", "cem"]);
    }

    #[test]
    fn after_a_failed_write_the_log_takes_nothing_more() {
        let dir = tempdir().unwrap();
        let (mut log, _) = Log::open(dir.path(), true).unwrap();
        log.append(b"ana", &live("1")).unwrap();
        let read_only = File::open(dir.path().join("log")).unwrap();
        let good = std::mem::replace(&mut log.file, read_only);
        assert!(log.append(b"ben", &live("2")).is_err(), "the disk said no");
        log.file = good;
        assert!(log.append(b"cem", &live("3")).is_err(), "half of ben may be in the file");
        assert_eq!(keys(&Log::open(dir.path(), true).unwrap().1), ["ana"]);
    }
}
