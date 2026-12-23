//! One search in 10,000 vectors of 128 numbers, for every version, and what it
//! costs to add one vector to the graph.
//!
//! cargo bench

use criterion::{criterion_group, criterion_main, BatchSize, Criterion};
use vector_index::{clouds, v0, v1, v2, v3};

const N: usize = 10_000;
const DIM: usize = 128;
const K: usize = 10;

fn search(c: &mut Criterion) {
    let mut points = clouds(N + 256, DIM, 50, 1);
    let queries = points.split_off(N);
    let file = std::env::temp_dir().join(format!("vector-bench-{}", std::process::id()));

    let every = v0::Index::new(points.clone());
    let cells = v1::Index::build(points.clone(), 100);
    let codes = v3::Index::build(&points, 100, 16, 256, &file).unwrap();
    let mut graph = v2::Index::new(16, 200, 1);
    for point in &points {
        graph.add(point.clone());
    }

    let mut group = c.benchmark_group("search_10000x128");
    // The queries take turns, so that no version answers one question from its caches.
    let mut turn = queries.iter().cycle();
    group.bench_function("v0_every_point", |b| b.iter(|| every.search(turn.next().unwrap(), K)));
    let mut turn = queries.iter().cycle();
    group.bench_function("v1_4_of_100_cells", |b| b.iter(|| cells.search(turn.next().unwrap(), K, 4)));
    let mut turn = queries.iter().cycle();
    group.bench_function("v2_graph_ef_50", |b| b.iter(|| graph.search(turn.next().unwrap(), K, 50)));
    let mut turn = queries.iter().cycle();
    group.bench_function("v3_codes_50_again", |b| {
        b.iter(|| codes.search(turn.next().unwrap(), K, 4, 50).unwrap())
    });
    group.finish();
    std::fs::remove_file(file).unwrap();
}

fn add(c: &mut Criterion) {
    let points = clouds(1000, DIM, 50, 1);
    c.bench_function("add_1000_to_the_graph", |b| {
        b.iter_batched(
            || points.clone(),
            |points| {
                let mut graph = v2::Index::new(16, 200, 1);
                for point in points {
                    graph.add(point);
                }
                graph
            },
            BatchSize::LargeInput,
        )
    });
}

criterion_group! {
    name = benches;
    config = Criterion::default().sample_size(20);
    targets = search, add
}
criterion_main!(benches);
