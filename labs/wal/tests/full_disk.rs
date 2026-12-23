//! What happens when the disk is full in the middle of a write.
//!
//! This test has a file of its own: the limit it sets is for the whole process,
//! and the tests of one file share a process.
#![cfg(unix)]

use std::path::Path;

use wal::{v1, v2, v3, LogRecord};

fn texts(records: &[LogRecord]) -> Vec<String> {
    records.iter().map(|r| String::from_utf8(r.decode_data()).unwrap()).collect()
}
fn on_disk(path: &Path) -> Vec<String> {
    texts(&v1::read_from(path, 0).unwrap())
}

/// `kill -9`: no destructor runs, so nothing in the program's memory is written.
fn kill<T>(program: T) {
    std::mem::forget(program);
}

/// A disk that is full for a moment: files of this process may not grow past
/// `bytes` until the returned value is dropped.
struct FullDisk(libc::rlimit);
impl FullDisk {
    fn at(bytes: u64) -> Self {
        unsafe {
            libc::signal(libc::SIGXFSZ, libc::SIG_IGN);
            let mut old: libc::rlimit = std::mem::zeroed();
            assert_eq!(libc::getrlimit(libc::RLIMIT_FSIZE, &mut old), 0);
            let tight = libc::rlimit { rlim_cur: bytes, rlim_max: old.rlim_max };
            assert_eq!(libc::setrlimit(libc::RLIMIT_FSIZE, &tight), 0);
            Self(old)
        }
    }
}
impl Drop for FullDisk {
    fn drop(&mut self) {
        unsafe { libc::setrlimit(libc::RLIMIT_FSIZE, &self.0) };
    }
}

/// Before the fix, the write after a failed one got the offset that the failed
/// one had on the disk: ask for offset 1 after a restart, get another record.
#[test]
fn after_a_failed_write_the_log_stops_until_it_is_opened_again() {
    let dir = tempfile::tempdir().unwrap();
    let big = [b'x'; 64];

    let path = dir.path().join("v1");
    let (mut log, _) = v1::Wal::open(&path).unwrap();
    log.append(b"first").unwrap();
    let full = FullDisk::at(20);
    assert!(log.append(&big).is_err());
    drop(full);
    assert!(log.append(b"second").is_err(), "nobody knows what is in the file now");
    kill(log);
    let (mut log, recovered) = v1::Wal::open(&path).unwrap();
    assert_eq!(texts(&recovered), ["first"]);
    assert_eq!(log.append(b"second").unwrap(), 1);
    assert_eq!(on_disk(&path), ["first", "second"]);

    let path = dir.path().join("v2");
    let (mut log, _) = v2::Wal::open(&path).unwrap();
    log.append(&big).unwrap();
    let full = FullDisk::at(20);
    assert!(log.commit().is_err());
    drop(full);
    assert!(log.commit().is_err() && log.append(b"next").is_err());
    kill(log);
    let (_, recovered) = v2::Wal::open(&path).unwrap();
    assert!(recovered.is_empty(), "half of the record was written, and it is cut off");

    let path = dir.path().join("v3");
    let (mut log, _) = v3::Wal::open(&path, 1 << 20).unwrap();
    log.append(&big).unwrap();
    let full = FullDisk::at(20);
    assert!(log.commit().is_err());
    drop(full);
    assert!(log.append(b"next").is_err());
}
