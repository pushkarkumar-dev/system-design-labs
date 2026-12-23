//! How long one command takes: over a real connection, and what the limit and
//! the log add to it.

use std::io::{Read, Write};
use std::net::TcpStream;

use criterion::{black_box, criterion_group, criterion_main, BenchmarkId, Criterion, Throughput};
use kv_cache::v1::{serve, share, Shared};
use kv_cache::{resp, v0, v2, v3, Store};

/// Starts the server in this program, and connects one client to it.
fn connect(store: Shared) -> TcpStream {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    listener.set_nonblocking(true).unwrap();
    std::thread::spawn(move || {
        let runtime = tokio::runtime::Runtime::new().unwrap();
        runtime.block_on(async {
            serve(tokio::net::TcpListener::from_std(listener).unwrap(), store).await;
        });
    });
    let client = TcpStream::connect(address).unwrap();
    client.set_nodelay(true).unwrap();
    client
}

/// One client that waits for each answer, and one that sends 100 commands at once.
fn over_the_network(c: &mut Criterion) {
    let mut client = connect(share(v0::Cache::default()));
    let get = resp::encode(&[b"GET", b"user:1"]);
    let mut group = c.benchmark_group("network-get");
    for at_once in [1, 100] {
        let commands = get.repeat(at_once);
        let mut answers = vec![0; b"$-1\r\n".len() * at_once];
        group.throughput(Throughput::Elements(at_once as u64));
        group.bench_function(BenchmarkId::new("commands-at-once", at_once), |b| {
            b.iter(|| {
                client.write_all(black_box(&commands)).unwrap();
                client.read_exact(&mut answers).unwrap();
            });
        });
    }
    group.finish();
}

/// A set into a full cache. v2 looks at every key to find the oldest one.
fn a_full_cache(c: &mut Criterion) {
    let mut group = c.benchmark_group("set-that-evicts");
    for keys in [1_000, 10_000, 50_000] {
        let mut cache = v2::Cache::new(keys);
        for i in 0..keys {
            cache.set(format!("old:{i}").as_bytes(), b"value", None, 0);
        }
        let mut i = 0;
        group.bench_function(BenchmarkId::new("v2", keys), |b| {
            b.iter(|| {
                i += 1;
                black_box(cache.set(format!("new:{i}").as_bytes(), b"value", None, 0));
            });
        });
    }
    group.finish();
}

/// A set without any eviction, with and without the log. Nothing waits for the disk.
fn the_log(c: &mut Criterion) {
    let dir = tempfile::tempdir().unwrap();
    let mut group = c.benchmark_group("set");
    let caches: [(&str, Box<dyn Store>); 2] = [
        ("v2-no-log", Box::new(v2::Cache::new(1_000))),
        ("v3-log", Box::new(v3::Cache::open(&dir.path().join("log"), 1_000, 0).unwrap())),
    ];
    for (name, mut cache) in caches {
        let mut i = 0;
        group.bench_function(name, |b| {
            b.iter(|| {
                i = (i + 1) % 1_000;
                cache.set(format!("user:{i}").as_bytes(), black_box(b"value"), None, 0).unwrap();
            });
        });
    }
    group.finish();
}

criterion_group!(benches, over_the_network, a_full_cache, the_log);
criterion_main!(benches);
