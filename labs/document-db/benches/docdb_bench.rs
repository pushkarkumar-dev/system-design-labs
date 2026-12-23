//! How long a find and an insert take in each version.
//!
//! The files were just written, so they come from the memory of the operating
//! system and not from the disk. An insert does not wait for the disk.

use criterion::{black_box, criterion_group, criterion_main, BenchmarkId, Criterion};
use document_db::{open, Document, Store};
use serde_json::{json, Value};
use tempfile::tempdir;

const USERS: usize = 10_000;

fn object(value: Value) -> Document {
    value.as_object().unwrap().clone()
}

fn user(i: usize) -> Document {
    object(json!({"email": format!("user{i}@example.com"), "city": format!("city {}", i % 20), "active": i % 2 == 0}))
}

fn load(store: &mut dyn Store, indexes: &[&str]) {
    for field in indexes {
        store.create_index("users", field).unwrap();
    }
    for i in 0..USERS {
        store.insert("users", user(i)).unwrap();
    }
}

/// One user out of 10,000, by email, and "active" in the filter, too.
fn finds(c: &mut Criterion) {
    let mut group = c.benchmark_group("docdb-find");
    group.sample_size(20);
    for version in 0..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path()).unwrap();
        load(&mut *store, &["active", "email"]);
        let one = object(json!({"email": "user4242@example.com"}));
        let two = object(json!({"active": true, "email": "user4242@example.com"}));
        for (what, filter) in [("email", one), ("active-and-email", two)] {
            group.bench_function(BenchmarkId::new(format!("v{version}"), what), |b| {
                b.iter(|| {
                    let found = store.find("users", black_box(&filter)).unwrap();
                    assert_eq!(found.documents.len(), 1);
                });
            });
        }
    }
    group.finish();
}

/// What each index adds to an insert.
fn inserts(c: &mut Criterion) {
    let mut group = c.benchmark_group("docdb-insert");
    group.sample_size(20);
    for (version, indexes) in [(0, &[][..]), (1, &[]), (3, &[]), (3, &["email"]), (3, &["email", "city", "active"])] {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path()).unwrap();
        load(&mut *store, indexes);
        let mut i = USERS;
        group.bench_function(BenchmarkId::new(format!("v{version}"), format!("{}-indexes", indexes.len())), |b| {
            b.iter(|| {
                i += 1;
                store.insert("users", black_box(user(i))).unwrap()
            });
        });
    }
    group.finish();
}

criterion_group!(benches, finds, inserts);
criterion_main!(benches);
