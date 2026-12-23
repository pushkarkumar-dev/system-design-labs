//! The same questions for all four versions: always the same answer, but not the
//! same work.

use property_graph_db::query::{parse, Query};
use property_graph_db::{properties, v0, v1, v2, v3, Answer, Cell, Graph, Looked, Properties, Trip, Value, Way};

type Run = fn(&Graph, &Query) -> Answer;
type Cheapest = fn(&Graph, &Trip) -> Result<(Option<Way>, Looked), String>;
const RUN: [(&str, Run); 4] = [("v0", v0::run), ("v1", v1::run), ("v2", v2::run), ("v3", v3::run)];
const CHEAPEST: [(&str, Cheapest); 4] =
    [("v0", v0::cheapest), ("v1", v1::cheapest), ("v2", v2::cheapest), ("v3", v3::cheapest)];

/// Numbers of the people in [`friends`].
const ALICE: usize = 0;
const DAVE: usize = 3;

/// Alice knows Bob and Carol, Bob knows Carol, Carol knows Dave, Dave knows Eve.
/// Alice has seen a film.
fn friends() -> Graph {
    let mut graph = Graph::default();
    for (name, age) in [("Alice", 30), ("Bob", 25), ("Carol", 28), ("Dave", 35), ("Eve", 22)] {
        let mut person = properties([("name", name)]);
        person.insert("age".into(), age.into());
        graph.add_node(&["Person"], person);
    }
    graph.add_node(&["Movie"], properties([("title", "Night Train")]));
    for (from, to) in [(0, 1), (0, 2), (1, 2), (2, 3), (3, 4)] {
        graph.add_edge(from, to, "KNOWS", Properties::new()).unwrap();
    }
    graph.add_edge(0, 5, "WATCHED", properties([("stars", 5)])).unwrap();
    graph.create_index("Person", "name");
    graph
}

/// The answer of all versions, after checking that it is the same.
fn ask(graph: &Graph, text: &str) -> Vec<Vec<Cell>> {
    let query = parse(text, &Properties::new()).unwrap();
    let expected = v0::run(graph, &query);
    for (name, run) in RUN {
        let answer = run(graph, &query);
        assert_eq!((answer.columns, answer.rows), (expected.columns.clone(), expected.rows.clone()), "{name}: {text}");
    }
    expected.rows
}

/// Like `ask`, for one column with texts.
fn names(graph: &Graph, text: &str) -> Vec<String> {
    let name = |row: &Vec<Cell>| match &row[..] {
        [Cell::Value(Value::Text(name))] => name.clone(),
        _ => panic!("{text}: {row:?}"),
    };
    ask(graph, text).iter().map(name).collect()
}

fn looked(graph: &Graph, text: &str) -> Vec<(usize, usize)> {
    let query = parse(text, &Properties::new()).unwrap();
    RUN.iter().map(|(_, run)| run(graph, &query).looked).map(|looked| (looked.nodes, looked.edges)).collect()
}

fn way(graph: &Graph, from: usize, to: usize, kind: &str, cost: Option<&str>) -> Option<Way> {
    let trip = Trip { from, to, kind, cost };
    let expected = v0::cheapest(graph, &trip).unwrap().0;
    for (name, cheapest) in CHEAPEST {
        let found = cheapest(graph, &trip).unwrap().0;
        assert_eq!(found.as_ref().map(|way| way.cost), expected.as_ref().map(|way| way.cost), "{name}");
    }
    v3::cheapest(graph, &trip).unwrap().0
}

// ── Patterns ────────────────────────────────────────────────────────────────

#[test]
fn nodes_with_a_label() {
    assert_eq!(ask(&friends(), "MATCH (n:Person) RETURN n").len(), 5);
    assert_eq!(ask(&friends(), "MATCH (n) RETURN n").len(), 6);
    assert!(ask(&friends(), "MATCH (n:Company) RETURN n").is_empty());
}

/// In the old version this worked only when the node was called n.
#[test]
fn a_node_can_have_any_name() {
    for name in ["n", "p", "person"] {
        let text = format!(r#"MATCH ({name}:Person {{name: "Alice"}}) RETURN {name}"#);
        let rows = ask(&friends(), &text);
        assert_eq!(rows.len(), 1);
        assert!(matches!(&rows[0][0], Cell::Node(node) if node.id == ALICE));
    }
}

#[test]
fn conditions_can_be_on_both_ends() {
    let graph = friends();
    assert_eq!(names(&graph, r#"MATCH (n:Person) WHERE n.name = "Bob" RETURN n.name"#), ["Bob"]);
    assert_eq!(names(&graph, r#"MATCH (a)-[:KNOWS]->(b) WHERE b.name = "Carol" RETURN a.name"#), ["Alice", "Bob"]);
    assert_eq!(names(&graph, r#"MATCH (a)-->(b:Movie) RETURN b.title"#), ["Night Train"]);
    let text = r#"MATCH (a)-[:KNOWS]->(b) WHERE a.name = "Alice" AND b.age = 28 RETURN b.name"#;
    assert_eq!(names(&graph, text), ["Carol"]);
}

#[test]
fn every_edge_is_a_row() {
    let rows = ask(&friends(), "MATCH (n:Person)-[r:KNOWS]->(m:Person) RETURN n, m");
    assert_eq!(rows.len(), 5);
    assert!(rows.iter().all(|row| row.len() == 2));
}

/// Two ways lead to Carol, so she is there twice. And so is everybody behind her.
#[test]
fn every_path_is_a_row() {
    let graph = friends();
    let within = |hops: &str| {
        names(&graph, &format!(r#"MATCH (a {{name: "Alice"}})-[:KNOWS{hops}]->(b) RETURN b.name"#))
    };
    assert_eq!(within(""), ["Bob", "Carol"]);
    assert_eq!(within("*1..2"), ["Bob", "Carol", "Carol", "Dave"]);
    assert_eq!(within("*1..3"), ["Bob", "Carol", "Dave", "Carol", "Dave", "Eve"]);
    assert_eq!(within("*2"), ["Carol", "Dave"]);
    assert_eq!(within("*0..1"), ["Alice", "Bob", "Carol"]);
    assert_eq!(within("*"), ["Bob", "Carol", "Dave", "Eve", "Carol", "Dave", "Eve"]);
    let text = r#"MATCH (a {name: "Alice"})-[:KNOWS*1..3]->(b) RETURN DISTINCT b.name"#;
    assert_eq!(names(&graph, text), ["Bob", "Carol", "Dave", "Eve"]);
}

/// Dave knows Alice now. The search passes her again, but no edge twice.
#[test]
fn a_circle_comes_to_an_end() {
    let mut graph = friends();
    graph.add_edge(DAVE, ALICE, "KNOWS", Properties::new()).unwrap();
    let found = names(&graph, r#"MATCH (a {name: "Alice"})-[:KNOWS*]->(b) RETURN DISTINCT b.name"#);
    assert_eq!(found, ["Bob", "Carol", "Dave", "Eve", "Alice"]);
}

/// 8,000 people in a row. One call inside another for every hop would be too deep.
#[test]
fn a_very_long_path_is_no_problem() {
    let mut graph = Graph::default();
    for n in 0..8_000 {
        graph.add_node(&["Person"], Properties::new());
        if n > 0 {
            graph.add_edge(n - 1, n, "KNOWS", Properties::new()).unwrap();
        }
    }
    let query = parse("MATCH (a {first: true})-[*]->(b) RETURN b", &Properties::new()).unwrap();
    assert!(v3::run(&graph, &query).rows.is_empty());
    graph.nodes[0].properties.insert("first".into(), Value::Bool(true));
    assert_eq!(v3::run(&graph, &query).rows.len(), 7_999);
}

#[test]
fn a_missing_property_is_empty_and_fits_nothing() {
    let graph = friends();
    assert_eq!(ask(&graph, "MATCH (m:Movie) RETURN m.name, m.title"), [[Cell::Nothing, Cell::Value("Night Train".into())]]);
    assert!(ask(&graph, "MATCH (m:Movie) WHERE m.name = 1 RETURN m").is_empty());
}

#[test]
fn a_removed_edge_is_not_followed() {
    let mut graph = friends();
    assert!(graph.remove_edge(1)); // Alice no longer knows Carol.
    assert_eq!(names(&graph, r#"MATCH (a {name: "Alice"})-[:KNOWS]->(b) RETURN b.name"#), ["Bob"]);
}

#[test]
fn the_index_knows_old_and_new_nodes() {
    let mut graph = friends();
    graph.add_node(&["Person", "Employee"], properties([("name", "Zoe")]));
    graph.add_node(&["Robot"], properties([("name", "Zoe")]));
    assert_eq!(ask(&graph, r#"MATCH (n:Person {name: "Zoe"}) RETURN n"#).len(), 1);
    assert_eq!(ask(&graph, r#"MATCH (n:Employee {name: "Zoe"}) RETURN n"#).len(), 1);
    assert_eq!(ask(&graph, r#"MATCH (n {name: "Zoe"}) RETURN n"#).len(), 2);
    graph.create_index("Person", "age");
    assert_eq!(names(&graph, "MATCH (n:Person {age: 28.0}) RETURN n.name"), ["Carol"]);
}

// ── How much is read ────────────────────────────────────────────────────────

/// Nodes and edges for each version. Alice has 3 edges, Bob 1, Carol 1.
#[test]
fn how_much_is_looked_at() {
    let graph = friends();
    let one = r#"MATCH (a:Person {name: "Alice"})-[:KNOWS]->(b) RETURN b.name"#;
    assert_eq!(looked(&graph, one), [(6, 6), (6, 3), (1, 3), (1, 3)]);
    // The edges of Alice, Bob and Carol are read, each once.
    let two = r#"MATCH (a:Person {name: "Alice"})-[:KNOWS*1..2]->(b) RETURN b.name"#;
    assert_eq!(looked(&graph, two), [(6, 18), (6, 5), (1, 5), (1, 5)]);
    // The edges point away from their start, so this question has to go through all people.
    let back = r#"MATCH (a:Person)-[:KNOWS]->(b:Person {name: "Carol"}) RETURN a.name"#;
    assert_eq!(looked(&graph, back), [(6, 30), (6, 6), (5, 6), (5, 6)]);
}

/// 1,000 strangers who know each other. The answer is the same as before.
#[test]
fn strangers_cost_only_the_old_versions() {
    let mut graph = friends();
    for n in 6..1006 {
        graph.add_node(&["Person"], properties([("name", format!("stranger {n}").as_str())]));
        if n > 6 {
            graph.add_edge(n - 1, n, "KNOWS", Properties::new()).unwrap();
        }
    }
    let text = r#"MATCH (a:Person {name: "Alice"})-[:KNOWS]->(b) RETURN b.name"#;
    assert_eq!(names(&graph, text), ["Bob", "Carol"]);
    assert_eq!(looked(&graph, text), [(1006, 1005), (1006, 3), (1, 3), (1, 3)]);
}

// ── The cheapest way ────────────────────────────────────────────────────────

/// Roads as (from, to, km).
fn roads(cities: usize, roads: &[(usize, usize, Value)]) -> Graph {
    let mut graph = Graph::default();
    for _ in 0..cities {
        graph.add_node(&["City"], Properties::new());
    }
    for (from, to, km) in roads {
        graph.add_edge(*from, *to, "ROAD", properties([("km", km.clone())])).unwrap();
    }
    graph
}

/// The old version ignored whole numbers and took the direct road here.
#[test]
fn a_detour_can_be_cheaper() {
    for (one, ten) in [(Value::Int(1), Value::Int(10)), (Value::Float(1.0), Value::Float(10.0))] {
        let graph = roads(3, &[(0, 2, ten), (0, 1, one.clone()), (1, 2, one)]);
        let found = way(&graph, 0, 2, "ROAD", Some("km")).unwrap();
        assert_eq!(found, Way { cost: 2.0, nodes: vec![0, 1, 2], edges: vec![1, 2] });
        let found = way(&graph, 0, 2, "ROAD", None).unwrap();
        assert_eq!(found, Way { cost: 1.0, nodes: vec![0, 2], edges: vec![0] });
    }
}

#[test]
fn ways_in_the_graph_of_friends() {
    let mut graph = friends();
    assert_eq!(way(&graph, 0, 4, "KNOWS", None).unwrap().nodes, [0, 2, 3, 4]);
    assert_eq!(way(&graph, 0, 0, "KNOWS", None).unwrap(), Way { cost: 0.0, nodes: vec![0], edges: vec![] });
    assert_eq!(way(&graph, 4, 0, "KNOWS", None), None);
    assert_eq!(way(&graph, 0, 5, "KNOWS", None), None);
    graph.remove_edge(1);
    assert_eq!(way(&graph, 0, 4, "KNOWS", None).unwrap().nodes, [0, 1, 2, 3, 4]);
}

/// Many small graphs with made-up roads: trying everything and Dijkstra agree.
#[test]
fn the_cheapest_way_is_really_the_cheapest() {
    let mut n = 7u32;
    let mut next = |below: usize| {
        n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (n >> 8) as usize % below
    };
    for _ in 0..200 {
        let list: Vec<_> = (0..14).map(|_| (next(7), next(7), Value::Int(next(20) as i64))).collect();
        way(&roads(7, &list), 0, 6, "ROAD", Some("km"));
    }
}

/// Eight cities, and a road from each to each. Between two of them there are 1,957 ways.
#[test]
fn trying_all_ways_explodes() {
    let pairs = (0..8).flat_map(|a| (0..8).map(move |b| (a, b))).filter(|(a, b)| a != b);
    let list: Vec<_> = pairs.map(|(a, b)| (a, b, Value::Int(1 + (a as i64 - b as i64).abs()))).collect();
    let graph = roads(8, &list);
    let trip = Trip { from: 0, to: 7, kind: "ROAD", cost: Some("km") };
    let looked = CHEAPEST.map(|(_, cheapest)| cheapest(&graph, &trip).unwrap().1);
    assert_eq!(looked.map(|looked| looked.nodes), [1957, 1957, 1957, 7]);
    assert_eq!(looked.map(|looked| looked.edges), [1957 * 56, 1957 * 7, 1957 * 7, 49]);
}

#[test]
fn a_road_without_a_usable_cost_is_an_error() {
    let graph = roads(2, &[(0, 1, Value::Int(-1))]);
    let error = |cost: &str, to: usize| {
        let trip = Trip { from: 0, to, kind: "ROAD", cost: Some(cost) };
        let errors = CHEAPEST.map(|(_, cheapest)| cheapest(&graph, &trip).unwrap_err());
        assert!(errors.iter().all(|error| *error == errors[0]));
        errors[0].clone()
    };
    assert_eq!(error("km", 1), "edge 0 has a km of -1: less than 0 doesn't work");
    assert_eq!(error("toll", 1), "edge 0 has no number toll");
    assert_eq!(error("km", 2), "there is no node 2");
}
