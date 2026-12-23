//! Packing and unpacking 120 points in v0, v1 and v2, and the store of v3 with a day
//! of points: inserting, reading ten minutes, and charts from points, minutes and hours.
//!
//! cargo bench

use criterion::{criterion_group, criterion_main, BenchmarkId, Criterion, Throughput};
use timeseries_db::v3::{Store, DAY, HOUR, MINUTE};
use timeseries_db::{v0, v1, v2, Point};

const START: i64 = 1_699_999_200_000;

fn points(count: i64) -> Vec<Point> {
    (0..count)
        .map(|i| Point { time: START + i * 10_000, value: (45 + i * 7 % 10) as f64 / 100.0 })
        .collect()
}

fn packing(c: &mut Criterion) {
    let points = points(120);
    let mut group = c.benchmark_group("pack_120_points");
    group.throughput(Throughput::Elements(120));
    group.bench_function("v0", |b| b.iter(|| v0::pack(&points)));
    group.bench_function("v1", |b| b.iter(|| v1::pack(&points)));
    group.bench_function("v2", |b| b.iter(|| v2::pack(&points)));
    group.finish();

    let mut group = c.benchmark_group("unpack_120_points");
    group.throughput(Throughput::Elements(120));
    let (whole, times, both) = (v0::pack(&points), v1::pack(&points), v2::pack(&points));
    group.bench_function("v0", |b| b.iter(|| v0::unpack(&whole)));
    group.bench_function("v1", |b| b.iter(|| v1::unpack(&times)));
    group.bench_function("v2", |b| b.iter(|| v2::unpack(&both)));
    group.finish();
}

fn store(c: &mut Criterion) {
    let mut store = Store::default();
    for point in points(DAY / 10_000) {
        store.insert("cpu", point).unwrap();
    }
    c.bench_function("read_10_minutes_of_a_day", |b| {
        b.iter(|| store.points("cpu", START + 12 * HOUR, START + 12 * HOUR + 10 * MINUTE))
    });
    let mut group = c.benchmark_group("chart_of_a_day");
    for (name, step) in [("from_points", 10_000), ("from_minutes", MINUTE), ("from_hours", HOUR)] {
        group.bench_function(BenchmarkId::from_parameter(name), |b| {
            b.iter(|| store.chart("cpu", START, START + DAY - 1, step))
        });
    }
    group.finish();

    let mut time = START + DAY;
    c.bench_function("insert_one_point", |b| {
        b.iter(|| {
            time += 10_000;
            store.insert("cpu", Point { time, value: 0.5 }).unwrap()
        })
    });
}

criterion_group!(benches, packing, store);
criterion_main!(benches);
