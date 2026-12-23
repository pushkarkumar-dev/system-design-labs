//! The search itself. It is the same for all versions: they differ only in how
//! they find the start and the edges of a node.

use crate::query::{Column, Hops, Query};
use crate::{Answer, Cell, Edge, Graph, Looked, Node, NodeId, Result, Trip, Way};

/// What each version does in its own way. Both functions count what they look at.
pub trait Access {
    /// The nodes that can be the start of the pattern. It is checked afterwards
    /// whether they really fit.
    fn starts(&self, graph: &Graph, query: &Query, looked: &mut Looked) -> Vec<NodeId>;

    /// The edges that leave a node, the oldest first.
    fn leaving<'g>(&self, graph: &'g Graph, node: NodeId, looked: &mut Looked) -> Vec<&'g Edge>;
}

/// Finds everything that fits the pattern: one row for every path.
pub fn run(access: &impl Access, graph: &Graph, query: &Query) -> Answer {
    let mut looked = Looked::default();
    let mut rows = Vec::new();
    for start in access.starts(graph, query, &mut looked) {
        let start = &graph.nodes[start];
        if !query.start.fits(start) {
            continue;
        }
        let ends = match &query.hops {
            None => vec![start.id],
            Some(hops) => follow(access, graph, start.id, hops, &mut looked),
        };
        for end in ends {
            let row = query.columns.iter().map(|column| cell(column, start, &graph.nodes[end])).collect();
            if !query.distinct || !rows.contains(&row) {
                rows.push(row);
            }
        }
    }
    Answer { columns: query.columns.iter().map(|column| column.title.clone()).collect(), rows, looked }
}

/// Goes on from the start along every edge that fits, and returns the node at the
/// end of every path. No edge is used twice in one path, so a circle comes to an end.
fn follow(access: &impl Access, graph: &Graph, start: NodeId, hops: &Hops, looked: &mut Looked) -> Vec<NodeId> {
    let mut ends = Vec::new();
    // Paths that can go on: the node where each one is now, and its edges.
    let mut open = vec![(start, Vec::new())];
    while let Some((node, path)) = open.pop() {
        if path.len() >= hops.min && hops.end.fits(&graph.nodes[node]) {
            ends.push(node);
        }
        if path.len() == hops.max {
            continue;
        }
        let edges = access.leaving(graph, node, looked);
        // The last one that is put in comes out first, so the oldest edge goes in last.
        for edge in edges.iter().rev() {
            if hops.fit(edge) && !path.contains(&edge.id) {
                let mut longer = path.clone();
                longer.push(edge.id);
                open.push((edge.to, longer));
            }
        }
    }
    ends
}

fn cell(column: &Column, start: &Node, end: &Node) -> Cell {
    let node = if column.of_end { end } else { start };
    match &column.property {
        None => Cell::Node(node.clone()),
        Some(name) => node.properties.get(name).cloned().map_or(Cell::Nothing, Cell::Value),
    }
}

/// Tries every way that visits no node twice, and keeps the cheapest.
/// With each node that is added there can be many times more ways.
pub fn cheapest(access: &impl Access, graph: &Graph, trip: &Trip) -> Result<(Option<Way>, Looked)> {
    crate::check(graph, trip)?;
    let mut tries = Tries { access, graph, trip, looked: Looked::default(), best: None };
    tries.go_on(Way { cost: 0.0, nodes: vec![trip.from], edges: Vec::new() })?;
    Ok((tries.best, tries.looked))
}

struct Tries<'a, A> {
    access: &'a A,
    graph: &'a Graph,
    trip: &'a Trip<'a>,
    looked: Looked,
    best: Option<Way>,
}

impl<A: Access> Tries<'_, A> {
    fn go_on(&mut self, way: Way) -> Result<()> {
        let here = way.nodes[way.nodes.len() - 1];
        if here == self.trip.to {
            let old = self.best.as_ref().map(|best| best.cost);
            if old.is_none_or(|old| way.cost < old) {
                self.best = Some(way);
            }
            return Ok(());
        }
        self.looked.nodes += 1;
        let edges = self.access.leaving(self.graph, here, &mut self.looked);
        for edge in edges {
            let kind_fits = edge.kind == self.trip.kind;
            if kind_fits && !way.nodes.contains(&edge.to) {
                let mut longer = way.clone();
                longer.cost += edge.cost(self.trip)?;
                longer.nodes.push(edge.to);
                longer.edges.push(edge.id);
                self.go_on(longer)?;
            }
        }
        Ok(())
    }
}
