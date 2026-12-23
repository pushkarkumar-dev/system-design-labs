//! How long an answer takes in each version: 1,000,000 orders, in groups of 65,536.
//!
//! The file was just written, so it comes from the memory of the operating system
//! and not from the disk. With a real disk or a network, the bytes that are not
//! read would count even more.

use columnar_storage::sample::orders;
use columnar_storage::{equal, read, write, Query};
use criterion::{black_box, criterion_group, criterion_main, BenchmarkId, Criterion};
use tempfile::tempdir;

const ROWS: usize = 1_000_000;
const GROUP_ROWS: usize = 65_536;

fn reads(c: &mut Criterion) {
    let table = orders(ROWS);
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    let mut group = c.benchmark_group("columnar-read");
    group.sample_size(10);
    for version in 0..=3 {
        write(version, &table, GROUP_ROWS, &path).unwrap();
        for (what, query, rows) in [
            ("amount-of-one-day", Query::new(&["amount"], &[equal("day", 3)]), 500),
            ("amount-of-all-rows", Query::new(&["amount"], &[]), ROWS),
        ] {
            group.bench_function(BenchmarkId::new(format!("v{version}"), what), |b| {
                b.iter(|| {
                    let answer = read(version, &path, black_box(&query)).unwrap();
                    assert_eq!(answer.table.rows(), rows);
                });
            });
        }
    }
    group.finish();
}

/// v3 tries three ways for every block. This is what it pays for that.
fn writes(c: &mut Criterion) {
    let table = orders(ROWS);
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    let mut group = c.benchmark_group("columnar-write");
    group.sample_size(10);
    for version in 0..=3 {
        group.bench_function(format!("v{version}"), |b| {
            b.iter(|| write(version, black_box(&table), GROUP_ROWS, &path).unwrap());
        });
    }
    group.finish();
}

criterion_group!(benches, reads, writes);
criterion_main!(benches);
