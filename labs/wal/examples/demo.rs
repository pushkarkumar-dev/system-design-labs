//! The four versions, one after the other: write, restart, look what is left.
//! Run with: cargo run --example demo

use std::io;
use std::time::Duration;

use wal::group::Group;
use wal::{v0, v1, v2, v3, LogRecord};

fn show(records: &[LogRecord]) {
    let texts: Vec<_> = records
        .iter()
        .map(|r| format!("{}: {}", r.offset, String::from_utf8_lossy(&r.decode_data())))
        .collect();
    println!("  after a restart: {}", if texts.is_empty() { "nothing".into() } else { texts.join(", ") });
}

fn main() -> io::Result<()> {
    let dir = std::env::temp_dir().join(format!("wal-demo-{}", std::process::id()));
    std::fs::create_dir_all(&dir)?;

    println!("v0  memory only");
    let mut log = v0::Wal::new();
    for data in ["paid 40", "paid 7", "paid 12"] {
        log.append(data.as_bytes());
    }
    drop(log);
    show(&v0::Wal::new().replay(0));

    println!("v1  a file, and one fsync for every record");
    let path = dir.join("v1.log");
    {
        let (mut log, _) = v1::Wal::open(&path)?;
        for data in ["paid 40", "paid 7", "paid 12"] {
            log.append(data.as_bytes())?;
        }
    }
    // A power cut in the middle of the last record.
    let size = std::fs::metadata(&path)?.len();
    std::fs::OpenOptions::new().write(true).open(&path)?.set_len(size - 5)?;
    println!("  the last record is torn in half");
    show(&v1::Wal::open(&path)?.1);

    println!("v2  one fsync for a group");
    let path = dir.join("v2.log");
    let group = Group::start(v2::Wal::open(&path)?.0, Duration::from_millis(20));
    std::thread::scope(|threads| {
        for i in 1..=5 {
            let group = &group;
            threads.spawn(move || group.write(format!("writer {i}").as_bytes()).unwrap());
        }
    });
    show(&v1::read_from(&path, 0)?);

    println!("v3  segments and a checkpoint");
    let folder = dir.join("v3");
    let (mut log, _) = v3::Wal::open(&folder, 39)?; // a segment is full after three records here
    for i in 0..8 {
        log.append(format!("r{i:03}").as_bytes())?;
        log.commit()?;
    }
    println!("  8 records in {} files", log.segment_count());
    let deleted = log.checkpoint(6)?;
    println!("  checkpoint at 6: {deleted} files deleted");
    drop(log);
    show(&v3::Wal::open(&folder, 39)?.1);

    std::fs::remove_dir_all(&dir)
}
