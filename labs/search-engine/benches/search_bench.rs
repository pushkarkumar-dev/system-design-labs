//! Questions with two words in 20,000 made-up documents, for every version, and
//! how long it takes to pack and unpack one long list.
//!
//! cargo bench

use criterion::{criterion_group, criterion_main, Criterion, Throughput};
use search_engine::{v0, v1, v2, v3};

const DOCS: u32 = 20_000;

/// 40 words per document. Word 0 is in nearly every document, word 900 in few.
fn text(doc: u32) -> String {
    let mut n = doc.wrapping_mul(2_654_435_761);
    let mut words = Vec::new();
    for _ in 0..40 {
        n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let share = f64::from(n >> 8) / f64::from(1 << 24);
        words.push(format!("w{}", (share.powi(3) * 1000.0) as u32));
    }
    words.join(" ")
}

fn search(c: &mut Criterion) {
    let (mut plain, mut counts, mut bm25) =
        (v0::Index::default(), v1::Index::default(), v2::Index::default());
    let mut lists = v1::Lists::default();
    for doc in 1..=DOCS {
        let text = text(doc);
        // The numbers are all new, so there is nothing to remove.
        plain.add(doc, &text);
        counts.add(doc, &text);
        bm25.add(doc, &text);
        lists.add(doc, &search_engine::words(&text));
    }

    let mut group = c.benchmark_group("two_words_in_20000_documents");
    group.bench_function("v0_no_order", |b| b.iter(|| plain.search("w3 w300")));
    group.bench_function("v1_counts", |b| b.iter(|| counts.search("w3 w300", 10)));
    group.bench_function("v2_bm25", |b| b.iter(|| bm25.search("w3 w300", 10)));
    group.finish();

    let list = &lists.of["w3"];
    let bytes = v3::pack(list);
    let mut group = c.benchmark_group("one_list");
    group.throughput(Throughput::Elements(list.len() as u64));
    group.bench_function("pack", |b| b.iter(|| v3::pack(list)));
    group.bench_function("unpack", |b| b.iter(|| v3::unpack(&bytes)));
    group.finish();
}

criterion_group!(benches, search);
criterion_main!(benches);
