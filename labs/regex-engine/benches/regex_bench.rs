//! How long does one search take? The pattern is compiled before.

use criterion::{criterion_group, criterion_main, BenchmarkId, Criterion};
use regex_engine::{v0, v1, v2, Engine};

fn compare(c: &mut Criterion, name: &str, pattern: &str, texts: &[(usize, String)]) {
    let mut group = c.benchmark_group(name);
    for (size, text) in texts {
        let mut v0 = v0::Engine::new(pattern).unwrap();
        // A look costs the same however many there are, so v0 may run on.
        v0.max_looks = usize::MAX;
        group.bench_function(BenchmarkId::new("v0", size), |b| b.iter(|| v0.is_match(text)));
        let mut v1 = v1::Engine::new(pattern).unwrap();
        group.bench_function(BenchmarkId::new("v1", size), |b| b.iter(|| v1.is_match(text)));
        // The table is full after the first round, so this measures the lookups.
        let mut v2 = v2::Engine::new(pattern).unwrap();
        group.bench_function(BenchmarkId::new("v2", size), |b| b.iter(|| v2.is_match(text)));
    }
    group.finish();
}

/// A pattern that is harmless for all three.
fn email(c: &mut Criterion) {
    let text = "ann@example.com".to_string();
    compare(c, "email", r"^\w+@\w+\.\w+$", &[(text.len(), text)]);
}

/// Every further `a` doubles the work of v0.
fn attack(c: &mut Criterion) {
    let texts = [10, 12, 14, 16].map(|n| (n, "a".repeat(n) + "b"));
    compare(c, "attack", "^(a+)+$", &texts);
}

/// A long text without a match, and a pattern that can begin everywhere.
fn long_text(c: &mut Criterion) {
    let texts = [100, 1000].map(|n| (n, "a".repeat(n)));
    compare(c, "long-text", "[a-z]+[0-9]", &texts);
}

criterion_group!(benches, email, attack, long_text);
criterion_main!(benches);
