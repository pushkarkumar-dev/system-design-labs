//! The same graph and the same questions for v0, v1, v2 and v3.
//!
//! cargo run --example demo

use property_graph_db::query::parse;
use property_graph_db::{properties, v0, v1, v2, v3, Cell, Graph, Properties, Trip, Value};

fn main() {
    let mut graph = Graph::default();
    for name in ["Alice", "Bob", "Carol", "Dave", "Eve"] {
        graph.add_node(&["Person"], properties([("name", name)]));
    }
    for (from, to) in [(0, 1), (0, 2), (1, 2), (2, 3), (3, 4)] {
        graph.add_edge(from, to, "KNOWS", Properties::new()).unwrap();
    }
    graph.create_index("Person", "name");

    println!("nodes and edges looked at:");
    println!("{:>50} {:>11} {:>11} {:>11}", "v0", "v1", "v2", "v3");
    let questions = [
        ("whom Alice knows", r#"MATCH (a:Person {name: "Alice"})-[:KNOWS]->(b) RETURN b.name"#),
        ("over 1 to 3 hops", r#"MATCH (a:Person {name: "Alice"})-[:KNOWS*1..3]->(b) RETURN b.name"#),
        ("who knows Carol", r#"MATCH (a:Person)-[:KNOWS]->(b {name: "Carol"}) RETURN a.name"#),
    ];
    for (name, text) in questions {
        ask(&graph, name, text);
    }

    println!("the same with 10,000 strangers who know each other:");
    for n in 0..10_000 {
        graph.add_node(&["Person"], properties([("name", format!("stranger {n}").as_str())]));
        if n > 0 {
            graph.add_edge(n + 4, n + 5, "KNOWS", Properties::new()).unwrap();
        }
    }
    for (name, text) in &questions[..2] {
        ask(&graph, name, text);
    }

    println!("the cheapest way between two of 8 cities, with a road from each to each:");
    let mut map = Graph::default();
    for _ in 0..8 {
        map.add_node(&["City"], Properties::new());
    }
    for (a, b) in (0..8).flat_map(|a| (0..8).map(move |b| (a, b))).filter(|(a, b)| a != b) {
        let km = 1 + (a as i64 - b as i64).pow(2);
        map.add_edge(a, b, "ROAD", properties([("km", km)])).unwrap();
    }
    let trip = Trip { from: 0, to: 7, kind: "ROAD", cost: Some("km") };
    let found = [v0::cheapest, v1::cheapest, v2::cheapest, v3::cheapest].map(|cheapest| cheapest(&map, &trip).unwrap());
    line("one trip", found.each_ref().map(|(_, looked)| (looked.nodes, looked.edges)));
    let ways = found.map(|(way, _)| way.unwrap());
    println!("  {} km by v0, {} km by v3 over the cities {:?}", ways[0].cost, ways[3].cost, ways[3].nodes);
}

fn ask(graph: &Graph, name: &str, text: &str) {
    let query = parse(text, &Properties::new()).unwrap();
    let answers = [v0::run, v1::run, v2::run, v3::run].map(|run| run(graph, &query));
    line(name, answers.each_ref().map(|answer| (answer.looked.nodes, answer.looked.edges)));
    let names = answers[3].rows.iter().map(|row| match &row[0] {
        Cell::Value(Value::Text(name)) => name.as_str(),
        _ => "?",
    });
    println!("    {}", names.collect::<Vec<_>>().join(", "));
}

fn line(name: &str, looked: [(usize, usize); 4]) {
    let numbers = looked.map(|(nodes, edges)| format!("{:>11}", format!("{nodes} {edges}")));
    println!("  {name:37} {}", numbers.join(" "));
}
