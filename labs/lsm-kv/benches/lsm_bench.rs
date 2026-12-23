//! How long a get and a put take in each version.
//!
//! The files were just written, so they come from the memory of the operating
//! system and not from the disk. Each get still opens its files and checks the
//! records, so more files take more time.

use criterion::{black_box, criterion_group, criterion_main, BenchmarkId, Criterion};
use lsm_kv::{open, Options, Store};
use tempfile::tempdir;

const KEYS: usize = 20_000;

fn key(i: usize) -> String {
    format!("user:{i:08}")
}

/// 20,000 keys in the order 0, 7, 14, …, so every sorted file covers all of them.
fn load(store: &mut dyn Store) {
    for i in 0..KEYS {
        store.put(key(i * 7 % KEYS).as_bytes(), format!("{i:064}").as_bytes()).unwrap();
    }
}

fn gets(c: &mut Criterion) {
    let mut group = c.benchmark_group("lsm-get");
    group.sample_size(20);
    for version in 0..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), Options { sync: false, ..Options::default() }).unwrap();
        load(&mut *store);
        for (what, end) in [("there", ""), ("not-there", "x")] {
            let mut i = 0;
            group.bench_function(BenchmarkId::new(format!("v{version}"), what), |b| {
                b.iter(|| {
                    i = (i + 7919) % KEYS;
                    let found = store.get(black_box((key(i) + end).as_bytes())).unwrap();
                    assert_eq!(found.is_some(), end.is_empty());
                });
            });
        }
    }
    group.finish();
}

/// With flushes and merges in it. Only the first one waits for the disk.
fn puts(c: &mut Criterion) {
    let mut group = c.benchmark_group("lsm-put");
    group.sample_size(20);
    for (version, sync) in [(3, true), (1, false), (2, false), (3, false)] {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), Options { sync, ..Options::default() }).unwrap();
        let mut i = 0;
        group.bench_function(BenchmarkId::new(format!("v{version}"), format!("sync-{sync}")), |b| {
            b.iter(|| {
                i += 1;
                store.put(black_box(key(i).as_bytes()), black_box(&[7; 64])).unwrap();
            });
        });
    }
    group.finish();
}

criterion_group!(benches, gets, puts);
criterion_main!(benches);
