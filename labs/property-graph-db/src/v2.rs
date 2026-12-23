//! v2: an index for the start.
//!
//! `Person, name, "Alice"` leads straight to her node. For a label alone there is a
//! list too. The index is needed once per question: from there on every step
//! follows edges, as in v1.
//!
//! What is bad: "the cheapest way from Oslo to Rome" still tries every way there is.

use std::collections::BTreeMap;

use crate::paths::{self, Access};
use crate::query::{NodePattern, Query};
use crate::v1::EdgesAtTheNode;
use crate::{Answer, Edge, Graph, Looked, Node, NodeId, Result, Trip, Way};

#[derive(Debug, Default)]
pub struct Indexes {
    /// label → its nodes
    labels: BTreeMap<String, Vec<NodeId>>,
    /// label and property → value → its nodes
    properties: BTreeMap<(String, String), Values>,
}

type Values = BTreeMap<String, Vec<NodeId>>;

impl Indexes {
    /// Every new node has to come through here, or the indexes don't know it.
    pub fn add(&mut self, node: &Node) {
        for label in &node.labels {
            self.labels.entry(label.clone()).or_default().push(node.id);
        }
        for ((label, property), values) in &mut self.properties {
            put(node, label, property, values);
        }
    }

    pub fn create(&mut self, label: &str, property: &str, nodes: &[Node]) {
        let mut values = Values::new();
        for node in nodes {
            put(node, label, property, &mut values);
        }
        self.properties.insert((label.into(), property.into()), values);
    }

    /// The nodes that can fit, or `None` if no index helps.
    fn find(&self, pattern: &NodePattern) -> Option<&[NodeId]> {
        let label = pattern.label.as_ref()?;
        for (property, value) in &pattern.wanted {
            let index = (label.clone(), property.clone());
            if let Some(values) = self.properties.get(&index) {
                let nodes = values.get(&value.key());
                return Some(nodes.map_or(&[], Vec::as_slice));
            }
        }
        let nodes = self.labels.get(label);
        Some(nodes.map_or(&[], Vec::as_slice))
    }
}

fn put(node: &Node, label: &str, property: &str, values: &mut Values) {
    let Some(value) = node.properties.get(property) else { return };
    if node.labels.iter().any(|own| own == label) {
        values.entry(value.key()).or_default().push(node.id);
    }
}

pub struct StartFromIndex;

impl Access for StartFromIndex {
    fn starts(&self, graph: &Graph, query: &Query, looked: &mut Looked) -> Vec<NodeId> {
        match graph.indexes.find(&query.start) {
            Some(nodes) => {
                looked.nodes += nodes.len();
                nodes.to_vec()
            }
            None => EdgesAtTheNode.starts(graph, query, looked),
        }
    }

    fn leaving<'g>(&self, graph: &'g Graph, node: NodeId, looked: &mut Looked) -> Vec<&'g Edge> {
        EdgesAtTheNode.leaving(graph, node, looked)
    }
}

pub fn run(graph: &Graph, query: &Query) -> Answer {
    paths::run(&StartFromIndex, graph, query)
}

pub fn cheapest(graph: &Graph, trip: &Trip) -> Result<(Option<Way>, Looked)> {
    paths::cheapest(&StartFromIndex, graph, trip)
}
