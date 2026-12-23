//! v0: all edges in one list, like a table of friendships.
//!
//! What is bad: to find the friends of one person, the friendships of all people
//! are read. And again for the friends of each friend.

use crate::paths::{self, Access};
use crate::query::Query;
use crate::{Answer, Edge, Graph, Looked, NodeId, Result, Trip, Way};

pub struct OneList;

impl Access for OneList {
    fn starts(&self, graph: &Graph, _: &Query, looked: &mut Looked) -> Vec<NodeId> {
        looked.nodes += graph.nodes.len();
        (0..graph.nodes.len()).collect()
    }

    fn leaving<'g>(&self, graph: &'g Graph, node: NodeId, looked: &mut Looked) -> Vec<&'g Edge> {
        let mut found = Vec::new();
        for edge in graph.edges.values() {
            looked.edges += 1;
            if edge.from == node {
                found.push(edge);
            }
        }
        found
    }
}

pub fn run(graph: &Graph, query: &Query) -> Answer {
    paths::run(&OneList, graph, query)
}

pub fn cheapest(graph: &Graph, trip: &Trip) -> Result<(Option<Way>, Looked)> {
    paths::cheapest(&OneList, graph, trip)
}
