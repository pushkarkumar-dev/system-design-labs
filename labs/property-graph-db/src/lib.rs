//! A property graph database in four versions. A graph has nodes, such as people
//! or cities, and edges between them, such as friendships or roads. Both can have
//! properties.
//!
//! - [`v0`]: all edges in one list. Every hop reads the whole list.
//! - [`v1`]: every node has a list of its own edges. A hop reads only this one.
//! - [`v2`]: an index finds the node where the search starts.
//! - [`v3`]: finds the cheapest way without trying every way.
//!
//! All versions answer the same two questions: `run` finds everything that fits a
//! pattern, `cheapest` finds the best way between two nodes. The answers are the
//! same. What differs is how many nodes and edges are looked at.

pub mod paths;
pub mod query;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// The number of a node is its place in the list of nodes.
pub type NodeId = usize;
pub type EdgeId = usize;
pub type Properties = BTreeMap<String, Value>;
/// An error is a sentence that says what is wrong.
pub type Result<T> = std::result::Result<T, String>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Bool(bool),
    Int(i64),
    Float(f64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Node {
    pub id: NodeId,
    pub labels: Vec<String>,
    pub properties: Properties,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Edge {
    pub id: EdgeId,
    pub from: NodeId,
    pub to: NodeId,
    pub kind: String,
    pub properties: Properties,
}

#[derive(Debug, Default)]
pub struct Graph {
    pub nodes: Vec<Node>,
    pub edges: BTreeMap<EdgeId, Edge>,
    next_edge: EdgeId,
    /// For v1 and later: the edges that leave each node.
    pub own_edges: v1::OwnEdges,
    /// For v2 and later.
    pub indexes: v2::Indexes,
}

impl Graph {
    pub fn add_node(&mut self, labels: &[&str], properties: Properties) -> NodeId {
        let id = self.nodes.len();
        let labels = labels.iter().map(|label| label.to_string()).collect();
        let node = Node { id, labels, properties };
        self.own_edges.add_node();
        self.indexes.add(&node);
        self.nodes.push(node);
        id
    }

    /// Adds an edge. Both nodes have to be there.
    pub fn add_edge(&mut self, from: NodeId, to: NodeId, kind: &str, properties: Properties) -> Result<EdgeId> {
        for node in [from, to] {
            if node >= self.nodes.len() {
                return Err(format!("there is no node {node}"));
            }
        }
        let id = self.next_edge;
        self.next_edge += 1;
        self.edges.insert(id, Edge { id, from, to, kind: kind.to_string(), properties });
        self.own_edges.add(from, id);
        Ok(id)
    }

    /// Returns whether the edge was there.
    pub fn remove_edge(&mut self, id: EdgeId) -> bool {
        let Some(edge) = self.edges.remove(&id) else { return false };
        self.own_edges.remove(edge.from, id);
        true
    }

    /// From now on the value of this property leads straight to the nodes with this label.
    pub fn create_index(&mut self, label: &str, property: &str) {
        self.indexes.create(label, property, &self.nodes);
    }
}

/// How much a search has read.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct Looked {
    pub nodes: usize,
    pub edges: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Answer {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Cell>>,
    pub looked: Looked,
}

/// One field of a row: a property, a whole node, or nothing if the node has no such property.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Cell {
    Value(Value),
    Node(Node),
    Nothing,
}

/// From where to where, along which edges, and what counts as cost.
#[derive(Debug, Clone, Copy)]
pub struct Trip<'a> {
    pub from: NodeId,
    pub to: NodeId,
    pub kind: &'a str,
    /// The property with the cost of an edge. `None`: every edge costs 1.
    pub cost: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Way {
    pub cost: f64,
    pub nodes: Vec<NodeId>,
    pub edges: Vec<EdgeId>,
}

/// Both ends of a trip have to be in the graph.
fn check(graph: &Graph, trip: &Trip) -> Result<()> {
    match [trip.from, trip.to].iter().find(|&&node| node >= graph.nodes.len()) {
        Some(node) => Err(format!("there is no node {node}")),
        None => Ok(()),
    }
}

impl Edge {
    /// What this edge costs on a trip. Without a usable number there is no honest answer.
    pub fn cost(&self, trip: &Trip) -> Result<f64> {
        let Some(property) = trip.cost else { return Ok(1.0) };
        match self.properties.get(property).and_then(Value::number) {
            Some(cost) if cost >= 0.0 => Ok(cost),
            Some(cost) => Err(format!("edge {} has a {property} of {cost}: less than 0 doesn't work", self.id)),
            None => Err(format!("edge {} has no number {property}", self.id)),
        }
    }
}

impl Value {
    pub fn number(&self) -> Option<f64> {
        match self {
            Value::Int(n) => Some(*n as f64),
            Value::Float(n) => Some(*n),
            _ => None,
        }
    }

    /// Equal values have the same key: 1 and 1.0 are both `1`, the text 1 is `"1"`.
    pub fn key(&self) -> String {
        match self {
            Value::Bool(yes) => yes.to_string(),
            Value::Int(n) => n.to_string(),
            // + 0.0 turns -0 into 0.
            Value::Float(n) => (n + 0.0).to_string(),
            Value::Text(text) => format!("{text:?}"),
        }
    }
}

impl PartialEq for Value {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::Int(a), Value::Int(b)) => a == b,
            (Value::Float(a), Value::Float(b)) => a == b,
            (Value::Text(a), Value::Text(b)) => a == b,
            (Value::Int(_), Value::Float(_)) | (Value::Float(_), Value::Int(_)) => self.key() == other.key(),
            _ => false,
        }
    }
}

impl From<&str> for Value {
    fn from(text: &str) -> Self {
        Value::Text(text.to_string())
    }
}

impl From<i64> for Value {
    fn from(n: i64) -> Self {
        Value::Int(n)
    }
}

impl From<f64> for Value {
    fn from(n: f64) -> Self {
        Value::Float(n)
    }
}

/// Properties from pairs: `properties([("name", "Alice")])`.
pub fn properties<V: Into<Value>>(pairs: impl IntoIterator<Item = (&'static str, V)>) -> Properties {
    pairs.into_iter().map(|(name, value)| (name.to_string(), value.into())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn two_people() -> Graph {
        let mut graph = Graph::default();
        graph.add_node(&["Person", "Employee"], properties([("name", "Alice")]));
        graph.add_node(&["Person"], properties([("name", "Bob")]));
        graph
    }

    #[test]
    fn nodes_and_edges_keep_their_properties() {
        let mut graph = two_people();
        let edge = graph.add_edge(0, 1, "KNOWS", properties([("since", 2020)])).unwrap();
        assert_eq!(graph.nodes[0].labels, ["Person", "Employee"]);
        assert_eq!(graph.nodes[0].properties["name"], "Alice".into());
        assert_eq!(graph.edges[&edge].properties["since"], 2020.into());
        assert_eq!((graph.edges[&edge].from, graph.edges[&edge].to), (0, 1));
    }

    #[test]
    fn an_edge_needs_both_nodes() {
        let mut graph = two_people();
        assert!(graph.add_edge(0, 2, "KNOWS", Properties::new()).is_err());
        assert!(graph.add_edge(2, 0, "KNOWS", Properties::new()).is_err());
        assert!(graph.edges.is_empty());
    }

    #[test]
    fn a_removed_edge_is_gone_and_its_number_is_not_used_again() {
        let mut graph = two_people();
        let first = graph.add_edge(0, 1, "KNOWS", Properties::new()).unwrap();
        assert!(graph.remove_edge(first));
        assert!(!graph.remove_edge(first));
        let second = graph.add_edge(1, 0, "KNOWS", Properties::new()).unwrap();
        assert_ne!(first, second);
    }

    #[test]
    fn whole_numbers_are_equal_with_and_without_a_point() {
        assert_eq!(Value::Int(1), Value::Float(1.0));
        assert_ne!(Value::Int(1), Value::Float(1.5));
        assert_ne!(Value::Int(1), Value::Text("1".into()));
        assert_ne!(Value::Int(1), Value::Bool(true));
        assert_eq!(Value::Int(1).key(), Value::Float(1.0).key());
        assert_eq!(Value::Float(0.0).key(), Value::Float(-0.0).key());
        assert_ne!(Value::Int(1).key(), Value::Text("1".into()).key());
    }
}
