//! # v3 — Segments and a checkpoint
//!
//! One file that only grows has two problems: the disk fills up, and every
//! restart reads all of it. v3 cuts the log into files ("segments"), each named
//! after the first offset inside:
//!
//! ```text
//! 00000000000000000000.log   offsets 0, 1, 2   closed
//! 00000000000000000003.log   offsets 3, 4, 5   closed
//! 00000000000000000006.log   offsets 6, 7      open: appends go here
//! CHECKPOINT                 3
//! ```
//!
//! `checkpoint(3)` means: the database has saved everything before offset 3 in
//! its own files. The log may forget it, so the first segment is deleted, and
//! the next restart starts reading at offset 3.
//!
//! The name of the file carries the offset, so deleting old segments does not
//! move the numbers of the records that stay.
//!
//! ## Damage
//!
//! Only the open segment can end in a torn record. A closed one was complete
//! and on the disk before the next one was started, so damage there comes from
//! the disk. v3 then refuses to open instead of cutting good records off.

use std::fs::{self, File, OpenOptions};
use std::io::{self, BufWriter, Write};
use std::path::{Path, PathBuf};

use crc32fast::Hasher;

use crate::{sync_dir, v1, LogRecord};

const MAGIC: u8 = 0xAB;
const HEADER_LEN: u64 = 9;

pub struct Wal {
    dir: PathBuf,
    writer: BufWriter<File>,
    /// First offset of every segment, oldest first. The last one is open.
    segments: Vec<u64>,
    active_bytes: u64,
    max_bytes: u64,
    next_offset: u64,
    unflushed: u64,
    failed: bool,
}

impl Wal {
    /// Open the log in `dir`. A segment is closed once it has `max_bytes`.
    /// Returns the records from the checkpoint on.
    pub fn open(dir: &Path, max_bytes: u64) -> io::Result<(Self, Vec<LogRecord>)> {
        fs::create_dir_all(dir)?;
        let start = read_checkpoint(dir)?;
        let mut segments = list_segments(dir)?;

        // The program may have died between the checkpoint and the deleting.
        drop_before(dir, &mut segments, start)?;

        if segments.is_empty() {
            File::create(segment_path(dir, start))?;
            sync_dir(dir)?;
            segments.push(start);
        }
        if segments[0] > start {
            return Err(damaged(format!("the records {start} to {} are missing", segments[0] - 1)));
        }

        let mut recovered = Vec::new();
        let mut next_offset = segments[0];
        for (i, &first) in segments.iter().enumerate() {
            let path = segment_path(dir, first);
            let records = match segments.get(i + 1) {
                None => v1::recover_and_truncate(&path)?,
                Some(&next) => read_closed(&path, next - first)?,
            };
            next_offset = first + records.len() as u64;
            recovered.extend(records.into_iter().map(|r| LogRecord { offset: first + r.offset, ..r }));
        }
        if next_offset < start {
            return Err(damaged(format!("the log ends at {next_offset}, before its checkpoint {start}")));
        }
        recovered.retain(|r| r.offset >= start);

        let path = segment_path(dir, segments[segments.len() - 1]);
        let file = OpenOptions::new().append(true).open(&path)?;
        let active_bytes = file.metadata()?.len();
        let wal = Self {
            dir: dir.to_path_buf(),
            writer: BufWriter::new(file),
            segments,
            active_bytes,
            max_bytes,
            next_offset,
            unflushed: 0,
            failed: false,
        };
        Ok((wal, recovered))
    }

    /// As in v2: into the program's own buffer. A full segment is closed first.
    pub fn append(&mut self, data: &[u8]) -> io::Result<u64> {
        let len = u32::try_from(data.len()).map_err(io::Error::other)?;
        self.begin()?;

        if self.active_bytes >= self.max_bytes && self.unflushed == 0 {
            self.roll()?;
        }

        let offset = self.next_offset;
        let crc = checksum(data);
        self.writer.write_all(&[MAGIC])?;
        self.writer.write_all(&crc.to_le_bytes())?;
        self.writer.write_all(&len.to_le_bytes())?;
        self.writer.write_all(data)?;

        self.failed = false;
        self.active_bytes += HEADER_LEN + u64::from(len);
        self.next_offset += 1;
        self.unflushed += 1;
        Ok(offset)
    }

    /// As in v2: one fsync for all the records that wait.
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
        Ok(count)
    }

    /// Start the next segment. The full one is complete and on the disk,
    /// because this only runs when nothing waits for a commit.
    fn roll(&mut self) -> io::Result<()> {
        let path = segment_path(&self.dir, self.next_offset);
        let file = OpenOptions::new().create_new(true).append(true).open(path)?;
        sync_dir(&self.dir)?;
        self.writer = BufWriter::new(file);
        self.segments.push(self.next_offset);
        self.active_bytes = 0;
        Ok(())
    }

    /// The database has saved everything before `offset` in its own files, so
    /// the log may forget it. Returns how many segments were deleted.
    ///
    /// The order matters: first the checkpoint is safe, then files go. The
    /// other way round, a power cut in between leaves a log that needs records
    /// it no longer has.
    pub fn checkpoint(&mut self, offset: u64) -> io::Result<usize> {
        if offset > self.next_offset - self.unflushed {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "that record is not on the disk yet"));
        }
        write_checkpoint(&self.dir, offset)?;
        drop_before(&self.dir, &mut self.segments, offset)
    }

    pub fn next_offset(&self) -> u64 {
        self.next_offset
    }

    pub fn segment_count(&self) -> usize {
        self.segments.len()
    }

    fn begin(&mut self) -> io::Result<()> {
        if std::mem::replace(&mut self.failed, true) {
            return Err(crate::failed_before());
        }
        Ok(())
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

/// Delete the segments that only hold records before `offset`. The open one stays.
fn drop_before(dir: &Path, segments: &mut Vec<u64>, offset: u64) -> io::Result<usize> {
    let mut dropped = 0;
    while segments.len() > 1 && segments[1] <= offset {
        fs::remove_file(segment_path(dir, segments[0]))?;
        segments.remove(0);
        dropped += 1;
    }
    Ok(dropped)
}

/// A closed segment must be complete: every byte belongs to a good record.
fn read_closed(path: &Path, expected: u64) -> io::Result<Vec<LogRecord>> {
    let (records, good_bytes) = v1::recover(path)?;
    if good_bytes != fs::metadata(path)?.len() || records.len() as u64 != expected {
        return Err(damaged(format!(
            "{} is damaged at record {} of {expected}",
            path.display(),
            records.len() + 1
        )));
    }
    Ok(records)
}

fn segment_path(dir: &Path, first_offset: u64) -> PathBuf {
    dir.join(format!("{first_offset:020}.log"))
}

fn list_segments(dir: &Path) -> io::Result<Vec<u64>> {
    let mut segments = Vec::new();
    for entry in fs::read_dir(dir)? {
        let name = entry?.file_name();
        if let Some(first) = name.to_str().and_then(|n| n.strip_suffix(".log")).and_then(|n| n.parse().ok()) {
            segments.push(first);
        }
    }
    segments.sort_unstable();
    Ok(segments)
}

fn read_checkpoint(dir: &Path) -> io::Result<u64> {
    match fs::read_to_string(dir.join("CHECKPOINT")) {
        Ok(text) => text.trim().parse().map_err(|_| damaged("CHECKPOINT is not a number".into())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(0),
        Err(e) => Err(e),
    }
}

/// Write a new file, fsync it, then rename it over the old one: after a power
/// cut there is either the old checkpoint or the new one, never half of one.
fn write_checkpoint(dir: &Path, offset: u64) -> io::Result<()> {
    let new = dir.join("CHECKPOINT.new");
    let mut file = File::create(&new)?;
    writeln!(file, "{offset}")?;
    file.sync_all()?;
    fs::rename(&new, dir.join("CHECKPOINT"))?;
    sync_dir(dir)
}

fn checksum(data: &[u8]) -> u32 {
    let mut h = Hasher::new();
    h.update(data);
    h.finalize()
}

fn damaged(what: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    /// Records of 4 bytes are 13 bytes on disk, so 39 bytes make segments of three.
    const THREE: u64 = 39;

    fn fill(wal: &mut Wal, from: u32, to: u32) {
        for i in from..to {
            wal.append(format!("r{i:03}").as_bytes()).unwrap();
            wal.commit().unwrap();
        }
    }
    fn offsets(records: &[LogRecord]) -> Vec<u64> {
        records.iter().map(|r| r.offset).collect()
    }

    #[test]
    fn a_full_segment_is_closed_and_the_offsets_go_on() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 8);
        assert_eq!(list_segments(dir.path()).unwrap(), [0, 3, 6]);

        let (wal, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!(offsets(&records), (0..8).collect::<Vec<u64>>());
        assert_eq!(records[7].decode_data(), b"r007");
        assert_eq!((wal.next_offset(), wal.segment_count()), (8, 3));
    }

    #[test]
    fn a_group_is_never_split_over_two_segments() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        for i in 0..5 {
            wal.append(format!("r{i:03}").as_bytes()).unwrap();
        }
        assert_eq!(wal.commit().unwrap(), 5);
        fill(&mut wal, 5, 6);
        assert_eq!(list_segments(dir.path()).unwrap(), [0, 5]);
    }

    #[test]
    fn a_checkpoint_deletes_old_segments_and_the_restart_reads_the_rest() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 8);
        assert_eq!(wal.checkpoint(4).unwrap(), 1);
        assert_eq!(list_segments(dir.path()).unwrap(), [3, 6]);

        let (mut wal, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!(offsets(&records), [4, 5, 6, 7]);
        assert_eq!(wal.append(b"r008").unwrap(), 8);
    }

    #[test]
    fn a_checkpoint_cannot_run_ahead_of_the_disk() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        wal.append(b"r000").unwrap();
        assert!(wal.checkpoint(1).is_err());
        wal.commit().unwrap();
        assert_eq!(wal.checkpoint(1).unwrap(), 0);
        let (wal, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!((records.len(), wal.next_offset()), (0, 1));
    }

    #[test]
    fn deleting_that_was_cut_short_is_finished_on_open() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 8);
        write_checkpoint(dir.path(), 6).unwrap(); // the power failed right after this
        let (_, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!(offsets(&records), [6, 7]);
        assert_eq!(list_segments(dir.path()).unwrap(), [6]);
    }

    #[test]
    fn a_torn_record_in_the_open_segment_is_cut_off() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 5);
        let open = segment_path(dir.path(), 3);
        let size = fs::metadata(&open).unwrap().len();
        OpenOptions::new().write(true).open(&open).unwrap().set_len(size - 6).unwrap();

        let (mut wal, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!(offsets(&records), [0, 1, 2, 3]);
        assert_eq!(wal.append(b"new4").unwrap(), 4);
        wal.commit().unwrap();
        let (_, records) = Wal::open(dir.path(), THREE).unwrap();
        assert_eq!(records[4].decode_data(), b"new4");
    }

    #[test]
    fn damage_in_a_closed_segment_is_reported_and_nothing_is_cut() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 5);
        let closed = segment_path(dir.path(), 0);
        let mut bytes = fs::read(&closed).unwrap();
        bytes[13 + 10] ^= 1; // one bit in the data of the second record
        fs::write(&closed, &bytes).unwrap();

        let error = Wal::open(dir.path(), THREE).err().unwrap();
        assert_eq!(error.kind(), io::ErrorKind::InvalidData);
        assert!(error.to_string().contains("record 2 of 3"), "{error}");
        assert_eq!(fs::read(&closed).unwrap(), bytes, "the file is as it was");
    }

    #[test]
    fn a_missing_segment_is_noticed() {
        let dir = tempdir().unwrap();
        let (mut wal, _) = Wal::open(dir.path(), THREE).unwrap();
        fill(&mut wal, 0, 8);
        fs::remove_file(segment_path(dir.path(), 0)).unwrap();
        assert!(Wal::open(dir.path(), THREE).err().unwrap().to_string().contains("missing"));
        fs::remove_file(segment_path(dir.path(), 3)).unwrap();
        assert!(Wal::open(dir.path(), THREE).is_err());
    }
}
