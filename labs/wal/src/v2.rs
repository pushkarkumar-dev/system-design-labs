//! # v2 — Group commit WAL
//!
//! The key insight: an fsync takes about as long for one small record as for
//! forty. So let forty writers share one. `benches/wal_bench.rs` measures it.
//!
//! ## How it works
//!
//! `append()` puts a record into the program's own buffer and returns at once.
//! `commit()` moves everything that waits there to the disk with one fsync.
//!
//! The promise moves with it: `append()` returning means nothing yet, only
//! `commit()` returning does. A caller that answers its writers before the
//! commit is fast and wrong. `group.rs` is a caller that does it right: it
//! collects writes from many threads, commits once, then answers all of them.

use std::fs::{File, OpenOptions};
use std::io::{self, BufWriter, Write};
use std::path::Path;

use crc32fast::Hasher;

use crate::LogRecord;

const MAGIC: u8 = 0xAB;

pub struct Wal {
    writer: BufWriter<File>,
    next_offset: u64,
    unflushed: u64,
    failed: bool,
}

impl Wal {
    pub fn open(path: &Path) -> io::Result<(Self, Vec<LogRecord>)> {
        // Same on-disk format as v1, so reuse its recovery. It also truncates
        // any torn tail, so the first append after a crash starts right after
        // the last valid record instead of after the garbage.
        let recovered = if path.exists() {
            crate::v1::recover_and_truncate(path)?
        } else {
            Vec::new()
        };

        let next_offset = recovered.len() as u64;
        let file = OpenOptions::new().create(true).append(true).open(path)?;
        crate::sync_parent(path)?;

        Ok((
            Self { writer: BufWriter::new(file), next_offset, unflushed: 0, failed: false },
            recovered,
        ))
    }

    /// Put a record into the program's own buffer. No flush and no fsync: if
    /// the program is killed before `commit()` returns, the record is gone.
    pub fn append(&mut self, data: &[u8]) -> io::Result<u64> {
        let len = u32::try_from(data.len()).map_err(io::Error::other)?;
        self.begin()?;

        let offset = self.next_offset;
        let crc = checksum(data);

        self.writer.write_all(&[MAGIC])?;
        self.writer.write_all(&crc.to_le_bytes())?;
        self.writer.write_all(&len.to_le_bytes())?;
        self.writer.write_all(data)?;

        self.failed = false;
        self.next_offset += 1;
        self.unflushed += 1;
        Ok(offset)
    }

    /// Flush to the operating system AND fsync to the disk, once for all the
    /// records that wait. This is the group commit: N records, 1 fsync call.
    pub fn commit(&mut self) -> io::Result<u64> {
        let count = self.unflushed;
        if count == 0 {
            return Ok(0);
        }
        self.begin()?;
        self.writer.flush()?;
        self.writer.get_ref().sync_all()?;
        self.failed = false;
        self.unflushed = 0;
        tracing::debug!("committed {} records in one fsync", count);
        Ok(count)
    }

    /// As in v1: after a failed write or fsync the log refuses to go on.
    fn begin(&mut self) -> io::Result<()> {
        if std::mem::replace(&mut self.failed, true) {
            return Err(crate::failed_before());
        }
        Ok(())
    }

    /// Append and immediately commit (same behaviour as v1, for comparison).
    pub fn append_sync(&mut self, data: &[u8]) -> io::Result<u64> {
        let offset = self.append(data)?;
        self.commit()?;
        Ok(offset)
    }

    pub fn pending_count(&self) -> u64 {
        self.unflushed
    }
}

impl crate::group::Log for Wal {
    fn append(&mut self, data: &[u8]) -> io::Result<u64> {
        Wal::append(self, data)
    }
    fn commit(&mut self) -> io::Result<u64> {
        Wal::commit(self)
    }
    fn next_offset(&self) -> u64 {
        self.next_offset
    }
}

fn checksum(data: &[u8]) -> u32 {
    let mut h = Hasher::new();
    h.update(data);
    h.finalize()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::NamedTempFile;

    /// Regression: records committed after a torn tail must survive the next
    /// recovery (the torn bytes are truncated on open).
    #[test]
    fn commit_after_torn_tail_is_recovered() {
        let f = NamedTempFile::new().unwrap();
        {
            let (mut wal, _) = Wal::open(f.path()).unwrap();
            wal.append(b"one").unwrap();
            wal.append(b"two").unwrap();
            wal.commit().unwrap();
        }

        // Torn tail: a partial header.
        {
            let mut file = OpenOptions::new().append(true).open(f.path()).unwrap();
            file.write_all(&[MAGIC, 0x01, 0x02, 0x03]).unwrap();
        }

        {
            let (mut wal, recovered) = Wal::open(f.path()).unwrap();
            assert_eq!(recovered.len(), 2);
            assert_eq!(wal.append(b"three").unwrap(), 2);
            wal.commit().unwrap();
        }

        let (_, recovered) = Wal::open(f.path()).unwrap();
        assert_eq!(recovered.len(), 3);
        assert_eq!(recovered[2].decode_data(), b"three");
    }
}
