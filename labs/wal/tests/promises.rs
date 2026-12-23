//! The promises of the log, one test each: what is still there after a crash.

use std::fs;
use std::path::Path;

use wal::{v1, v2, LogRecord};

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

#[test]
fn v2_a_killed_program_loses_what_was_not_committed() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("log");
    let (mut log, _) = v2::Wal::open(&path).unwrap();
    log.append(b"one").unwrap();
    log.append(b"two").unwrap();
    log.commit().unwrap();
    log.append(b"three").unwrap();
    kill(log);
    assert_eq!(on_disk(&path), ["one", "two"]);
}

#[test]
fn v1_a_killed_program_loses_nothing_that_got_an_ok() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("log");
    let (mut log, _) = v1::Wal::open(&path).unwrap();
    log.append(b"one").unwrap();
    log.append(b"two").unwrap();
    kill(log);
    assert_eq!(on_disk(&path), ["one", "two"]);
}

/// What v1 and v2 cannot do, written down: one damaged bit in an old record,
/// and the good records behind it are cut off too.
#[test]
fn v1_damage_in_the_middle_takes_everything_after_it() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("log");
    let (mut log, _) = v1::Wal::open(&path).unwrap();
    for data in ["one", "two", "three", "four"] {
        log.append(data.as_bytes()).unwrap();
    }
    drop(log);
    let mut bytes = fs::read(&path).unwrap();
    bytes[12 + 9] ^= 1; // the first byte of "two"
    fs::write(&path, bytes).unwrap();

    let (_, recovered) = v1::Wal::open(&path).unwrap();
    assert_eq!(texts(&recovered), ["one"]);
    assert_eq!(fs::metadata(&path).unwrap().len(), 12, "three and four are gone from the file");
}

#[test]
fn a_record_that_is_empty_or_binary_comes_back_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("log");
    let (mut log, _) = v1::Wal::open(&path).unwrap();
    let tricky: [&[u8]; 3] = [b"", &[0xAB, 0, 0, 0xAB], &[0; 20]];
    for data in tricky {
        log.append(data).unwrap();
    }
    let back: Vec<Vec<u8>> = v1::read_from(&path, 0).unwrap().iter().map(|r| r.decode_data()).collect();
    assert_eq!(back, tricky);
}
