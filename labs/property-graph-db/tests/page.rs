//! The page of this lab runs a small copy of the four versions in the browser.
//! `page_cases.txt` says what that copy answered (made by
//! `node tools/labs_check.mjs property-graph-db --write`). The real versions have
//! to give the same rows, the same ways, and to look at the same number of things.

use property_graph_db::query::parse;
use property_graph_db::{properties, v0, v1, v2, v3, Cell, Graph, Properties, Trip, Value};

const NAMES: [&str; 5] = ["Alice", "Bob", "Carol", "Dave", "Eve"];

/// Five people, and strangers who only know each other.
fn town(strangers: usize, friendships: &str) -> Graph {
    let mut graph = Graph::default();
    for name in NAMES {
        graph.add_node(&["Person"], properties([("name", name)]));
    }
    for pair in friendships.split(',') {
        let (from, to) = pair.split_once('-').unwrap();
        graph.add_edge(from.parse().unwrap(), to.parse().unwrap(), "KNOWS", Properties::new()).unwrap();
    }
    for n in 0..strangers {
        graph.add_node(&["Person"], properties([("name", format!("stranger {n}").as_str())]));
    }
    for n in 0..strangers {
        graph.add_edge(5 + n, 5 + (n + 1) % strangers, "KNOWS", Properties::new()).unwrap();
    }
    graph.create_index("Person", "name");
    graph
}

fn map(cities: usize, roads: &str) -> Graph {
    let mut graph = Graph::default();
    for _ in 0..cities {
        graph.add_node(&["City"], Properties::new());
    }
    for road in roads.split(',') {
        let part: Vec<i64> = road.split('-').map(|n| n.parse().unwrap()).collect();
        graph.add_edge(part[0] as usize, part[1] as usize, "ROAD", properties([("km", part[2])])).unwrap();
    }
    graph
}

#[test]
fn the_page_answers_like_the_code() {
    let mut graph = Graph::default();
    let mut checked = 0;
    let lines = include_str!("page_cases.txt").lines().filter(|l| !l.is_empty() && !l.starts_with('#'));
    for line in lines {
        let case = line.split("  #").next().unwrap();
        let part: Vec<&str> = case.split(' ').collect();
        let number = |i: usize| -> usize { part[i].parse().unwrap() };
        match part[0] {
            "town" => graph = town(number(1), part[2]),
            "map" => graph = map(number(1), part[2]),
            "ask" => {
                let text = format!(
                    r#"MATCH (a:Person {{name: "{}"}})-[:KNOWS*1..{}]->(b) RETURN b.name"#,
                    NAMES[number(3)],
                    number(2)
                );
                let query = parse(&text, &Properties::new()).unwrap();
                let run = [v0::run, v1::run, v2::run, v3::run][number(1)];
                let answer = run(&graph, &query);
                let names: Vec<&str> = answer
                    .rows
                    .iter()
                    .map(|row| match &row[0] {
                        Cell::Value(Value::Text(name)) => name.as_str(),
                        other => panic!("{line}: {other:?}"),
                    })
                    .collect();
                let names = if names.is_empty() { "nobody".to_string() } else { names.join(",") };
                let got = (answer.looked.nodes, answer.looked.edges, names);
                assert_eq!(got, (number(4), number(5), part[6].to_string()), "{line}");
                checked += 1;
            }
            "way" => {
                let trip = Trip { from: number(2), to: number(3), kind: "ROAD", cost: Some("km") };
                let cheapest = [v0::cheapest, v1::cheapest, v2::cheapest, v3::cheapest][number(1)];
                let (way, looked) = cheapest(&graph, &trip).unwrap();
                assert_eq!((looked.nodes, looked.edges), (number(4), number(5)), "{line}");
                let found = way.map_or("none".to_string(), |way| {
                    let cities: Vec<String> = way.nodes.iter().map(usize::to_string).collect();
                    format!("{} {}", way.cost, cities.join(","))
                });
                assert_eq!(found, part[6..].join(" "), "{line}");
                checked += 1;
            }
            other => panic!("unknown line {other}"),
        }
    }
    assert!(checked > 300, "only {checked} cases");
}
