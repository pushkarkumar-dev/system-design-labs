//! v3: the cheapest way (Dijkstra, 1959).
//!
//! It always goes on from the place that is cheapest to reach so far. When the goal
//! is the cheapest one, no other way can be better any more. Every place is
//! left only once, however many ways lead to it.
//!
//! Patterns are searched as in v2.

use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};

use crate::paths::Access;
use crate::query::Query;
use crate::v2::{self, StartFromIndex};
use crate::{check, Answer, EdgeId, Graph, Looked, NodeId, Result, Trip, Way};

/// What is known about the ways so far.
#[derive(Default)]
struct Known {
    best: BTreeMap<NodeId, Best>,
    /// The places that were reached but not left yet, the cheapest one first.
    open: BTreeSet<(Cost, NodeId)>,
}

/// The best way to a place.
struct Best {
    cost: f64,
    /// The last edge of this way. The start has none.
    last: Option<EdgeId>,
}

pub fn cheapest(graph: &Graph, trip: &Trip) -> Result<(Option<Way>, Looked)> {
    check(graph, trip)?;
    let mut looked = Looked::default();
    let mut known = Known::default();
    known.offer(trip.from, 0.0, None);
    while let Some((cost, node)) = known.pop() {
        if node == trip.to {
            return Ok((Some(known.way_to(node, graph)), looked));
        }
        looked.nodes += 1;
        let edges = StartFromIndex.leaving(graph, node, &mut looked);
        for edge in edges {
            if edge.kind == trip.kind {
                let new = cost + edge.cost(trip)?;
                known.offer(edge.to, new, Some(edge.id));
            }
        }
    }
    Ok((None, looked))
}

impl Known {
    /// A way to this place was found. It counts only if it is the cheapest so far.
    fn offer(&mut self, node: NodeId, cost: f64, last: Option<EdgeId>) {
        if let Some(old) = self.best.get(&node) {
            if old.cost <= cost {
                return;
            }
            self.open.remove(&(Cost(old.cost), node));
        }
        self.best.insert(node, Best { cost, last });
        self.open.insert((Cost(cost), node));
    }

    /// Takes the place that is cheapest to reach.
    fn pop(&mut self) -> Option<(f64, NodeId)> {
        self.open.pop_first().map(|(Cost(cost), node)| (cost, node))
    }

    /// From the goal back to the start, always along the last edge of the best way.
    fn way_to(&self, goal: NodeId, graph: &Graph) -> Way {
        let mut way = Way { cost: self.best[&goal].cost, nodes: vec![goal], edges: Vec::new() };
        let mut here = goal;
        while let Some(edge) = self.best[&here].last {
            here = graph.edges[&edge].from;
            way.nodes.insert(0, here);
            way.edges.insert(0, edge);
        }
        way
    }
}

pub fn run(graph: &Graph, query: &Query) -> Answer {
    v2::run(graph, query)
}

/// A number that can be sorted.
#[derive(Clone, Copy, PartialEq)]
struct Cost(f64);

impl Eq for Cost {}

impl Ord for Cost {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.total_cmp(&other.0)
    }
}

impl PartialOrd for Cost {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
