//! Friends of friends in a graph with 10,000 people and 50,000 friendships, for every
//! version, and the cheapest way through a grid of roads.
//!
//! cargo bench

use criterion::{criterion_group, criterion_main, Criterion};
use property_graph_db::query::parse;
use property_graph_db::{properties, v0, v1, v2, v3, Graph, Properties, Trip};

/// Everybody knows five others, in an order that looks random and is always the same.
fn people(count: usize) -> Graph {
    let mut graph = Graph::default();
    for n in 0..count {
        graph.add_node(&["Person"], properties([("name", format!("p{n}").as_str())]));
    }
    let mut n = 1u32;
    for person in 0..count {
        for _ in 0..5 {
            n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            graph.add_edge(person, (n >> 8) as usize % count, "KNOWS", Properties::new()).unwrap();
        }
    }
    graph.create_index("Person", "name");
    graph
}

fn patterns(c: &mut Criterion) {
    let graph = people(10_000);
    for (name, text) in [
        ("friends", r#"MATCH (a:Person {name: "p4711"})-[:KNOWS]->(b) RETURN b.name"#),
        ("friends_up_to_3_hops", r#"MATCH (a:Person {name: "p4711"})-[:KNOWS*1..3]->(b) RETURN b.name"#),
    ] {
        let query = parse(text, &Properties::new()).unwrap();
        let mut group = c.benchmark_group(name);
        group.sample_size(20);
        group.bench_function("v0", |b| b.iter(|| v0::run(&graph, &query)));
        group.bench_function("v1", |b| b.iter(|| v1::run(&graph, &query)));
        group.bench_function("v2", |b| b.iter(|| v2::run(&graph, &query)));
        group.finish();
    }
}

/// Roads to the right and down, `size` by `size` cities, 1 to 9 km long.
fn grid(size: usize) -> Graph {
    let mut graph = Graph::default();
    for _ in 0..size * size {
        graph.add_node(&["City"], Properties::new());
    }
    for city in 0..size * size {
        let km = |to: usize| properties([("km", (city * 31 + to * 17) as i64 % 9 + 1)]);
        if city % size + 1 < size {
            graph.add_edge(city, city + 1, "ROAD", km(city + 1)).unwrap();
        }
        if city + size < size * size {
            graph.add_edge(city, city + size, "ROAD", km(city + size)).unwrap();
        }
    }
    graph
}

fn ways(c: &mut Criterion) {
    let trip = |size: usize| Trip { from: 0, to: size * size - 1, kind: "ROAD", cost: Some("km") };
    let small = grid(6);
    let mut group = c.benchmark_group("cheapest_way_through_36_cities");
    group.sample_size(20);
    group.bench_function("v2_all_ways", |b| b.iter(|| v2::cheapest(&small, &trip(6)).unwrap()));
    group.bench_function("v3_dijkstra", |b| b.iter(|| v3::cheapest(&small, &trip(6)).unwrap()));
    group.finish();
    let big = grid(100);
    c.bench_function("cheapest_way_through_10000_cities_v3", |b| {
        b.iter(|| v3::cheapest(&big, &trip(100)).unwrap())
    });
}

criterion_group!(benches, patterns, ways);
criterion_main!(benches);
