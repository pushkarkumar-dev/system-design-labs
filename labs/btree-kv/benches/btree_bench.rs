//! Run with: cargo bench
//!
//! The records have a key of 20 bytes and a value of 68, the pages 4,096 bytes.

use std::fs::File;
use std::io;
use std::path::Path;

use btree_kv::disk::Disk;
use btree_kv::tree::Tree;
use btree_kv::{v0, v1, v2, v3};
use criterion::{black_box, criterion_group, criterion_main, Criterion, Throughput};
use tempfile::TempDir;

const PAGE: usize = 4096;
const RECORDS: u64 = 50_000;

/// Key and value number `i`. The keys come in a mixed order, so that the inserts
/// go to all parts of the tree and not only to its right end.
fn record(i: u64) -> (Vec<u8>, Vec<u8>) {
    let mixed = i.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    (format!("key:{mixed:016x}").into_bytes(), format!("val:{i:064}").into_bytes())
}

/// v0 waits for nothing. v1 waits for the disk once for each insert, v2 and v3 twice.
fn insert(c: &mut Criterion) {
    let dir = TempDir::new().unwrap();
    let path = |name: &str| dir.path().join(name);
    let trees: [(&str, Box<dyn Tree>); 4] = [
        ("v0-memory", Box::new(v0::BTree::new(PAGE))),
        ("v1-file", Box::new(v1::BTree::open(&path("v1.db"), PAGE).unwrap())),
        ("v2-log", Box::new(v2::BTree::open(&path("v2.db"), PAGE).unwrap())),
        ("v3-free-pages", Box::new(v3::BTree::open(&path("v3.db"), PAGE).unwrap())),
    ];
    let mut group = c.benchmark_group("btree-insert");
    group.throughput(Throughput::Elements(1));
    for (name, mut tree) in trees {
        let mut i = 0;
        group.bench_function(name, |b| {
            b.iter(|| {
                let (key, value) = record(i);
                tree.insert(black_box(&key), black_box(&value)).unwrap();
                i += 1;
            })
        });
    }
    group.finish();
}

/// A file that does not wait for the disk, only to fill a tree quickly.
struct NoSync(File);

impl Disk for NoSync {
    fn size(&self) -> io::Result<u64> {
        self.0.size()
    }
    fn read_at(&self, at: u64, bytes: &mut [u8]) -> io::Result<()> {
        self.0.read_at(at, bytes)
    }
    fn write_at(&mut self, at: u64, bytes: &[u8]) -> io::Result<()> {
        self.0.write_at(at, bytes)
    }
    fn set_size(&mut self, size: u64) -> io::Result<()> {
        self.0.set_size(size)
    }
    fn sync(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn filled(path: &Path) -> [(&'static str, Box<dyn Tree>); 2] {
    let file = File::options().read(true).write(true).create(true).truncate(true).open(path).unwrap();
    let mut memory = v0::BTree::new(PAGE);
    let mut on_disk = v1::BTree::on(Box::new(NoSync(file)), PAGE).unwrap();
    for (key, value) in (0..RECORDS).map(record) {
        memory.insert(&key, &value).unwrap();
        on_disk.insert(&key, &value).unwrap();
    }
    [("v0-memory", Box::new(memory)), ("v1-file", Box::new(on_disk))]
}

/// The file was just written, so the operating system still has all of it in
/// memory. These are numbers for a warm cache, not for reads from the disk.
fn read(c: &mut Criterion) {
    let dir = TempDir::new().unwrap();
    let trees = filled(&dir.path().join("tree.db"));

    let mut group = c.benchmark_group("btree-get");
    group.throughput(Throughput::Elements(1));
    for (name, tree) in &trees {
        let mut i = 0;
        group.bench_function(*name, |b| {
            b.iter(|| {
                let (key, _) = record(i * 7919 % RECORDS);
                assert!(tree.get(black_box(&key)).unwrap().is_some());
                i += 1;
            })
        });
    }
    group.finish();

    // 1/500 of all possible keys: about 100 records.
    let mut group = c.benchmark_group("btree-range-100-records");
    for (name, tree) in &trees {
        let mut i = 0;
        group.bench_function(*name, |b| {
            b.iter(|| {
                let from = u64::MAX / 500 * (i % 499);
                let to = from + u64::MAX / 500;
                let (from, to) = (format!("key:{from:016x}"), format!("key:{to:016x}"));
                i += 1;
                tree.range(black_box(from.as_bytes()), black_box(to.as_bytes())).unwrap()
            })
        });
    }
    group.finish();
}

criterion_group!(benches, insert, read);
criterion_main!(benches);
