//! The same input for all four versions, and how much work each of them has.
//! Run with: cargo run --release --example demo

use std::io;

use lsm_kv::{open, Options, Store};

const KEYS: usize = 1200;
const GETS: usize = 200;

/// What one get costs, on average.
fn cost(store: &dyn Store, key: impl Fn(usize) -> String) -> io::Result<String> {
    let before = store.work();
    for i in 0..GETS {
        store.get(key(i).as_bytes())?;
    }
    let work = store.work();
    let each = |now: u64, before: u64| (now - before) as f64 / GETS as f64;
    Ok(format!(
        "{:>7.2} files {:>8.1} records",
        each(work.files_opened, before.files_opened),
        each(work.records_read, before.records_read)
    ))
}

fn main() -> io::Result<()> {
    let dir = std::env::temp_dir().join(format!("lsm-demo-{}", std::process::id()));
    // Nothing waits for the disk here: this counts the work, not the time.
    let options = Options { memtable_keys: 50, sync: false, ..Options::default() };

    println!("{KEYS} keys, written twice. The memtable holds {} keys.", options.memtable_keys);
    for version in 0..=3 {
        let folder = dir.join(format!("v{version}"));
        let mut store = open(version, &folder, options)?;
        for i in 0..2 * KEYS {
            let key = format!("user:{:04}", i * 7 % KEYS);
            store.put(key.as_bytes(), format!("value {i}").as_bytes())?;
        }
        println!("\nv{version}  {} sorted files {:?}", store.files().len(), &store.files()[..store.files().len().min(3)]);
        println!("  a key that is there:     {}", cost(&*store, |i| format!("user:{:04}", i * 5))?);
        println!("  a key that is not there: {}", cost(&*store, |i| format!("user:{:04}x", i * 5))?);
        println!("  written into sorted files: {} records for {} puts", store.work().records_written, 2 * KEYS);

        store.delete(b"user:0007")?;
        drop(store);
        let store = open(version, &folder, options)?;
        println!("  after a restart, the deleted key is {:?}", store.get(b"user:0007")?);
    }
    std::fs::remove_dir_all(&dir)
}
