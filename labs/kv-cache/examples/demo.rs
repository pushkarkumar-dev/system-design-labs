//! The same day for each version: many customers, a full cache, a restart.
//! Run with: cargo run --release --example demo

use std::io;
use std::path::Path;

use kv_cache::{v0, v2, v3, Store};

const MINUTE: u64 = 60_000;

fn open(version: u32, log: &Path, now: u64) -> io::Result<Box<dyn Store>> {
    Ok(match version {
        0 => Box::new(v0::Cache::default()),
        2 => Box::new(v2::Cache::new(100)),
        _ => Box::new(v3::Cache::open(log, 100, now)?),
    })
}

fn main() -> io::Result<()> {
    let dir = std::env::temp_dir().join(format!("kv-demo-{}", std::process::id()));
    std::fs::create_dir_all(&dir)?;

    // v1 is the map of v0 behind the network, so here it would do the same.
    for version in [0, 2, 3] {
        println!("v{version}");
        let log = dir.join("log");
        let mut cache = open(version, &log, 0)?;

        cache.set(b"menu", b"soup, rice, tea", None, 0)?;
        cache.set(b"offer", b"tea for 1", Some(10 * MINUTE), 0)?;
        for i in 0..500 {
            cache.set(format!("customer:{i}").as_bytes(), b"...", None, MINUTE)?;
            cache.get(b"menu", MINUTE); // everybody reads the menu
        }
        let there = |yes: bool| if yes { "is there" } else { "is gone" };
        println!("  after 502 different keys, {} are in memory", cache.len());
        println!("  the menu, read by everybody:  {}", there(cache.get(b"menu", MINUTE).is_some()));
        println!("  the offer, read by nobody:    {}", there(cache.get(b"offer", MINUTE).is_some()));

        cache.set(b"offer", b"tea for 1", Some(10 * MINUTE), MINUTE)?;
        drop(cache);
        let mut cache = open(version, &log, 11 * MINUTE)?;
        println!("  after a restart ten minutes later, {} keys are in memory", cache.len());
        println!("  the menu:                     {}", there(cache.get(b"menu", 11 * MINUTE).is_some()));
        println!("  the offer, over by now:       {}", there(cache.get(b"offer", 11 * MINUTE).is_some()));
    }
    std::fs::remove_dir_all(&dir)
}
