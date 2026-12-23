//! v1: every node knows its own edges.
//!
//! This is what makes a graph database: a hop takes as long as this node has
//! edges. How many there are in the whole graph doesn't matter any more.
//!
//! What is bad: to find Alice, where the search starts, all nodes are read.

use crate::paths::{self, Access};
use crate::query::Query;
use crate::v0::OneList;
use crate::{Answer, Edge, EdgeId, Graph, Looked, NodeId, Result, Trip, Way};

/// For every node the edges that leave it.
#[derive(Debug, Default)]
pub struct OwnEdges {
    of: Vec<Vec<EdgeId>>,
}

impl OwnEdges {
    pub fn add_node(&mut self) {
        self.of.push(Vec::new());
    }

    pub fn add(&mut self, node: NodeId, edge: EdgeId) {
        self.of[node].push(edge);
    }

    pub fn remove(&mut self, node: NodeId, edge: EdgeId) {
        self.of[node].retain(|&own| own != edge);
    }
}

pub struct EdgesAtTheNode;

impl Access for EdgesAtTheNode {
    fn starts(&self, graph: &Graph, query: &Query, looked: &mut Looked) -> Vec<NodeId> {
        OneList.starts(graph, query, looked)
    }

    fn leaving<'g>(&self, graph: &'g Graph, node: NodeId, looked: &mut Looked) -> Vec<&'g Edge> {
        let mut found = Vec::new();
        for edge in &graph.own_edges.of[node] {
            looked.edges += 1;
            found.push(&graph.edges[edge]);
        }
        found
    }
}

pub fn run(graph: &Graph, query: &Query) -> Answer {
    paths::run(&EdgesAtTheNode, graph, query)
}

pub fn cheapest(graph: &Graph, trip: &Trip) -> Result<(Option<Way>, Looked)> {
    paths::cheapest(&EdgesAtTheNode, graph, trip)
}
