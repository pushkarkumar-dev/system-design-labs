//! How long does one stop take? The heap is built outside the timed part, and
//! every version has the same work: `old` objects that stay and 100 new ones,
//! 10 of them in use.

use criterion::{criterion_group, criterion_main, BatchSize, BenchmarkId, Criterion};
use garbage_collector::{v0, v1, v2, Memory};

const OLD: [usize; 3] = [1_000, 10_000, 100_000];

fn add_old(heap: &mut impl Memory, old: usize) {
    for _ in 0..old {
        let h = heap.alloc("old");
        heap.add_root(h);
    }
}

fn add_new(heap: &mut impl Memory) {
    for i in 0..100 {
        let h = heap.alloc("new");
        if i % 10 == 0 {
            heap.add_root(h);
        }
    }
}

fn one_stop(c: &mut Criterion) {
    let mut group = c.benchmark_group("one-stop");
    for old in OLD {
        // The heap comes back from each round, so that throwing it away is not
        // timed either.
        let build_v0 = || {
            let mut heap = v0::Heap::new();
            add_old(&mut heap, old);
            add_new(&mut heap);
            heap
        };
        group.bench_function(BenchmarkId::new("v0-everything", old), |b| {
            let stop = |mut heap: v0::Heap| {
                heap.collect();
                heap
            };
            b.iter_batched(build_v0, stop, BatchSize::LargeInput);
        });

        let build_v1 = || {
            let mut heap = v1::Heap::new();
            add_old(&mut heap, old);
            heap.collect_all();
            add_new(&mut heap);
            heap
        };
        group.bench_function(BenchmarkId::new("v1-small", old), |b| {
            let stop = |mut heap: v1::Heap| {
                heap.collect_young();
                heap
            };
            b.iter_batched(build_v1, stop, BatchSize::LargeInput);
        });
        group.bench_function(BenchmarkId::new("v1-full", old), |b| {
            let stop = |mut heap: v1::Heap| {
                heap.collect_all();
                heap
            };
            b.iter_batched(build_v1, stop, BatchSize::LargeInput);
        });

        // One step in the middle of the marking, and one in the middle of the sweep.
        let phases = [("v2-mark-100", v2::Phase::Mark), ("v2-sweep-100", v2::Phase::Sweep)];
        for (name, phase) in phases {
            let build_v2 = || {
                let mut heap = v2::Heap::new();
                add_old(&mut heap, old);
                add_new(&mut heap);
                heap.step(1);
                while heap.phase() != phase {
                    heap.step(1);
                }
                heap
            };
            group.bench_function(BenchmarkId::new(name, old), |b| {
                let stop = |mut heap: v2::Heap| {
                    heap.step(100);
                    heap
                };
                b.iter_batched(build_v2, stop, BatchSize::LargeInput);
            });
        }
    }
    group.finish();
}

criterion_group!(benches, one_stop);
criterion_main!(benches);
