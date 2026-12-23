//! v2: a graph (HNSW).
//!
//! Every point is linked with a few near ones. A search starts at one point and
//! walks along the links, always on from the closest point it knows. There are
//! no borders, and only the points next to the way are measured.
//!
//! Some points, picked at random, are on higher layers too. Up there are few
//! points, so the links are long: the walk first takes big steps, then small ones.
//!
//! What it costs: the walk jumps to any point at any time, so all vectors and
//! all links have to be in memory.

use std::collections::HashSet;

use crate::{closest, distance, Answer, Hit, Query, Rng};

pub struct Index {
    points: Vec<Vec<f32>>,
    /// links[id][layer] = the points that `id` leads to. Layer 0 has all points.
    links: Vec<Vec<Vec<usize>>>,
    /// Where every walk begins: a point on the highest layer.
    start: Option<usize>,
    /// Links a new point gets. On layer 0 a point can have twice as many.
    m: usize,
    /// How many near points a new point looks at before it chooses its links.
    width: usize,
    rng: Rng,
}

impl Index {
    pub fn new(m: usize, width: usize, seed: u32) -> Self {
        assert!(m > 1, "with one link per point there is no graph");
        Self { points: vec![], links: vec![], start: None, m, width, rng: Rng(seed) }
    }

    pub fn add(&mut self, point: Vec<f32>) -> usize {
        let id = self.points.len();
        let top = self.random_layer();
        self.points.push(point.clone());
        self.links.push(vec![Vec::new(); top + 1]);
        let Some(start) = self.start else {
            self.start = Some(id);
            return id;
        };

        let mut query = Query::new(&point);
        let mut here = query.measure(start, &self.points[start]);
        let highest = self.links[start].len() - 1;
        for layer in (top + 1..=highest).rev() {
            here = self.walk(&mut query, here, 1, layer)[0];
        }
        for layer in (0..=top.min(highest)).rev() {
            let near = self.walk(&mut query, here, self.width, layer);
            here = near[0];
            for friend in self.choose(near, self.m) {
                self.link(id, friend, layer);
                self.link(friend, id, layer);
            }
        }
        if top > highest {
            self.start = Some(id);
        }
        id
    }

    pub fn search(&self, query: &[f32], k: usize, ef: usize) -> Answer {
        let mut query = Query::new(query);
        let Some(start) = self.start else { return query.answer(vec![]) };
        let mut here = query.measure(start, &self.points[start]);
        for layer in (1..self.links[start].len()).rev() {
            here = self.walk(&mut query, here, 1, layer)[0];
        }
        let hits = self.walk(&mut query, here, ef.max(k), 0);
        query.answer(closest(hits, k))
    }

    /// Walks along the links of one layer and returns the `ef` closest points it
    /// met. A bigger `ef` looks around more and gets stuck less often.
    fn walk(&self, query: &mut Query, from: Hit, ef: usize, layer: usize) -> Vec<Hit> {
        let mut seen = HashSet::from([from.id]);
        let mut open = vec![from];
        let mut best = vec![from];
        while let Some(here) = take_closest(&mut open) {
            let full = best.len() == ef;
            if full && here.dist > best[ef - 1].dist {
                break;
            }
            for &next in &self.links[here.id][layer] {
                if seen.insert(next) {
                    let point = &self.points[next];
                    let hit = query.measure(next, point);
                    open.push(hit);
                    best.push(hit);
                }
            }
            best = closest(best, ef);
        }
        best
    }

    /// Picks up to `max` of the near points as links, the closest one first. Points
    /// that are closer to it than to us are left out: there is a way to them already.
    fn choose(&self, mut near: Vec<Hit>, max: usize) -> Vec<usize> {
        let mut picked = Vec::new();
        while picked.len() < max && !near.is_empty() {
            let friend = near.remove(0).id;
            picked.push(friend);
            near.retain(|hit| !self.closer_to(friend, hit));
        }
        picked
    }

    /// Whether the point is closer to the friend than to the one who chooses.
    fn closer_to(&self, friend: usize, hit: &Hit) -> bool {
        self.between(friend, hit.id) <= hit.dist
    }

    /// Adds a link. A point that has too many now chooses again.
    fn link(&mut self, from: usize, to: usize, layer: usize) {
        let max = if layer == 0 { 2 * self.m } else { self.m };
        self.links[from][layer].push(to);
        if self.links[from][layer].len() > max {
            self.links[from][layer] = self.choose(self.near(from, layer), max);
        }
    }

    /// Takes a point out. Every point that led to it can now choose from its links.
    pub fn remove(&mut self, id: usize) {
        for (layer, ways) in std::mem::take(&mut self.links[id]).into_iter().enumerate() {
            let max = if layer == 0 { 2 * self.m } else { self.m };
            for other in 0..self.points.len() {
                let Some(links) = self.links[other].get_mut(layer) else { continue };
                if !links.contains(&id) {
                    continue;
                }
                links.retain(|&to| to != id);
                for &way in &ways {
                    if way != other && !links.contains(&way) {
                        links.push(way);
                    }
                }
                self.links[other][layer] = self.choose(self.near(other, layer), max);
            }
        }
        self.points[id] = Vec::new();
        if self.start == Some(id) {
            let ids = (0..self.points.len()).filter(|&i| !self.links[i].is_empty());
            self.start = ids.max_by_key(|&i| self.links[i].len());
        }
    }

    /// The points that `id` leads to, the closest one first.
    fn near(&self, id: usize, layer: usize) -> Vec<Hit> {
        let hits = self.links[id][layer].iter().map(|&to| Hit { id: to, dist: self.between(id, to) });
        closest(hits.collect(), usize::MAX)
    }

    fn between(&self, a: usize, b: usize) -> f32 {
        distance(&self.points[a], &self.points[b])
    }

    /// Layer 0 for most points. One in `m` also gets layer 1, one in `m`·`m` layer 2, …
    fn random_layer(&mut self) -> usize {
        let chance = 1.0 - self.rng.next();
        (-chance.ln() / (self.m as f64).ln()) as usize
    }

    /// How many points there are, without the removed ones.
    pub fn len(&self) -> usize {
        self.links.iter().filter(|layers| !layers.is_empty()).count()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// How many points are on each layer.
    pub fn layer_sizes(&self) -> Vec<usize> {
        let highest = self.links.iter().map(Vec::len).max().unwrap_or(0);
        (0..highest).map(|l| self.links.iter().filter(|layers| layers.len() > l).count()).collect()
    }

    /// Bytes in memory.
    pub fn bytes(&self) -> usize {
        let numbers: usize = self.points.iter().map(|p| p.len() * 4).sum();
        let links: usize = self.links.iter().flatten().map(Vec::len).sum();
        numbers + links * size_of::<usize>()
    }
}

/// Takes the closest point out of the list.
fn take_closest(open: &mut Vec<Hit>) -> Option<Hit> {
    let (at, _) = open.iter().enumerate().min_by(|a, b| a.1.dist.total_cmp(&b.1.dist))?;
    Some(open.swap_remove(at))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clouds, recall, v0};

    fn build(points: &[Vec<f32>], m: usize) -> Index {
        let mut index = Index::new(m, 40, 1);
        for point in points {
            index.add(point.clone());
        }
        index
    }

    /// Follows all links of layer 0 from the start: how many points can be reached?
    fn reachable(index: &Index) -> usize {
        let mut seen = HashSet::from([index.start.unwrap()]);
        let mut open = vec![index.start.unwrap()];
        while let Some(id) = open.pop() {
            for &next in &index.links[id][0] {
                if seen.insert(next) {
                    open.push(next);
                }
            }
        }
        seen.len()
    }

    #[test]
    fn finds_nearly_all_neighbours_and_measures_only_a_part() {
        let mut points = clouds(2040, 16, 20, 1);
        let queries = points.split_off(2000);
        let index = build(&points, 8);
        let exact = v0::Index::new(points);
        let (mut found, mut measured) = (0.0, 0);
        for q in &queries {
            let answer = index.search(q, 10, 50);
            found += recall(&answer.hits, &exact.search(q, 10).hits);
            measured += answer.measured;
        }
        assert!(found / 40.0 > 0.99, "found {:.3}", found / 40.0);
        assert!(measured / 40 < 200, "measured {}", measured / 40);
    }

    #[test]
    fn each_layer_has_about_one_in_m_points_of_the_layer_below() {
        let mut index = Index::new(16, 40, 7);
        let mut sizes = [0; 3];
        for _ in 0..16_000 {
            for size in sizes.iter_mut().take(index.random_layer() + 1) {
                *size += 1;
            }
        }
        assert_eq!(sizes[0], 16_000);
        assert!((900..1100).contains(&sizes[1]), "{sizes:?}");
        assert!((40..90).contains(&sizes[2]), "{sizes:?}");
    }

    #[test]
    fn no_point_has_too_many_links() {
        let index = build(&clouds(400, 2, 5, 3), 4);
        for layers in &index.links {
            assert!(layers[0].len() <= 8);
            assert!(layers[1..].iter().all(|links| links.len() <= 4));
        }
    }

    #[test]
    fn every_point_can_be_reached() {
        let index = build(&clouds(600, 2, 8, 3), 4);
        assert_eq!(reachable(&index), 600);
    }

    /// 200 points in one place, then 200 far away from them.
    #[test]
    fn a_new_island_stays_connected() {
        let mut points = clouds(200, 2, 1, 1);
        points.extend(clouds(200, 2, 1, 2).iter().map(|p| vec![p[0] + 9.0, p[1]]));
        let index = build(&points, 4);
        assert_eq!(reachable(&index), 400);
        for (id, point) in points.iter().enumerate() {
            assert_eq!(index.search(point, 1, 20).hits[0].dist, 0.0, "point {id} was not found");
        }
    }

    #[test]
    fn a_removed_point_is_never_found_and_leaves_no_hole() {
        let points = clouds(300, 2, 6, 5);
        let mut index = build(&points, 4);
        for id in (0..300).step_by(2) {
            index.remove(id);
        }
        assert_eq!(index.len(), 150);
        assert_eq!(reachable(&index), 150);
        for (id, point) in points.iter().enumerate() {
            let hit = index.search(point, 1, 20).hits[0];
            assert_eq!(hit.id % 2, 1);
            assert!(id % 2 == 0 || hit.dist == 0.0);
        }
    }

    #[test]
    fn the_last_point_can_go_too() {
        let mut index = build(&clouds(5, 2, 1, 1), 4);
        for id in 0..5 {
            index.remove(id);
        }
        assert!(index.is_empty());
        assert!(index.search(&[0.0, 0.0], 1, 10).hits.is_empty());
        let id = index.add(vec![1.0, 1.0]);
        assert_eq!(index.search(&[0.0, 0.0], 1, 10).hits[0].id, id);
    }

    #[test]
    fn the_same_seed_builds_the_same_graph() {
        let points = clouds(200, 2, 4, 1);
        assert_eq!(build(&points, 4).links, build(&points, 4).links);
    }
}
