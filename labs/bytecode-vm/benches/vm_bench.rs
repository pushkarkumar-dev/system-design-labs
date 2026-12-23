//! How long does a program run on each version?

use criterion::{criterion_group, criterion_main, Criterion};
use bytecode_vm::{programs, v0, v1, v2, v3, Machine, Op, Value};

fn run<M: Machine>(program: &[Op]) -> Value {
    M::new(program.to_vec()).run().unwrap()
}

/// Only instructions, no calls: 11 of them for each number.
fn a_loop(c: &mut Criterion) {
    let program = programs::sum(1000);
    let mut group = c.benchmark_group("sum-to-1000");
    group.bench_function("v0", |b| b.iter(|| run::<v0::Vm>(&program)));
    group.bench_function("v1", |b| b.iter(|| run::<v1::Vm>(&program)));
    group.bench_function("v2", |b| b.iter(|| run::<v2::Vm>(&program)));
    group.bench_function("v3", |b| b.iter(|| run::<v3::Vm>(&program)));
    group.finish();
}

/// 21,891 calls. Hardly any of them is a tail call, so v3 can only lose here.
fn many_calls(c: &mut Criterion) {
    let program = programs::fib(20);
    let mut group = c.benchmark_group("fib-20");
    group.bench_function("v1", |b| b.iter(|| run::<v1::Vm>(&program)));
    group.bench_function("v2", |b| b.iter(|| run::<v2::Vm>(&program)));
    group.bench_function("v3", |b| b.iter(|| run::<v3::Vm>(&program)));
    group.finish();
}

/// 201 calls, and all but the first one are tail calls: a frame for each call
/// (v2), or one frame for all (v3).
fn tail_calls(c: &mut Criterion) {
    let program = programs::countdown(200);
    let mut group = c.benchmark_group("countdown-200");
    group.bench_function("v2", |b| b.iter(|| run::<v2::Vm>(&program)));
    group.bench_function("v3", |b| b.iter(|| run::<v3::Vm>(&program)));
    group.finish();
}

/// Three calls of a function that took a variable along: a copy (v1), or a box
/// that is shared (v2).
fn function_values(c: &mut Criterion) {
    let program = programs::counter();
    let mut group = c.benchmark_group("counter-3-calls");
    group.bench_function("v1", |b| b.iter(|| run::<v1::Vm>(&program)));
    group.bench_function("v2", |b| b.iter(|| run::<v2::Vm>(&program)));
    group.finish();
}

criterion_group!(benches, a_loop, many_calls, tail_calls, function_values);
criterion_main!(benches);
