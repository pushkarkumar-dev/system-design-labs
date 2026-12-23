//! v1: cells.
//!
//! k-means puts a centre into every crowd of points, and each point goes into
//! the cell of its nearest centre. A search measures the centres first and
//! opens only the nearest cells.
//!
//! What it can't see: a point just across the border. If the query is close to
//! the edge of its cell, its nearest point may be in a cell that stays closed.

use crate::{closest, distance, Answer, Query};

/// k-means stops after this many rounds.
const ROUNDS: usize = 10;

pub struct Index {
    centres: Vec<Vec<f32>>,
    /// cells[c] = the points whose nearest centre is c
    cells: Vec<Vec<usize>>,
    points: Vec<Vec<f32>>,
}

impl Index {
    pub fn build(points: Vec<Vec<f32>>, cells: usize) -> Self {
        let centres = centres(&points, cells);
        let cells = vec![Vec::new(); centres.len()];
        let mut index = Self { centres, cells, points: Vec::new() };
        for point in points {
            index.add(point);
        }
        index
    }

    /// The centres stay where they are, also when new points land elsewhere.
    pub fn add(&mut self, point: Vec<f32>) -> usize {
        let id = self.points.len();
        self.cells[nearest(&self.centres, &point)].push(id);
        self.points.push(point);
        id
    }

    pub fn search(&self, query: &[f32], k: usize, open: usize) -> Answer {
        let mut query = Query::new(query);
        let mut hits = Vec::new();
        for cell in query.near(&self.centres, open) {
            for &id in &self.cells[cell] {
                let point = &self.points[id];
                hits.push(query.measure(id, point));
            }
        }
        query.answer(closest(hits, k))
    }

    /// Which cell a point belongs to.
    pub fn cell_of(&self, point: &[f32]) -> usize {
        nearest(&self.centres, point)
    }

    pub fn cell_sizes(&self) -> Vec<usize> {
        self.cells.iter().map(Vec::len).collect()
    }

    /// Bytes in memory.
    pub fn bytes(&self) -> usize {
        let numbers = self.points.iter().chain(&self.centres).map(|p| p.len() * 4).sum::<usize>();
        numbers + self.points.len() * size_of::<usize>()
    }
}

/// The number of the centre that is closest to the point.
pub fn nearest(centres: &[Vec<f32>], point: &[f32]) -> usize {
    let mut best = 0;
    for c in 1..centres.len() {
        if distance(&centres[c], point) < distance(&centres[best], point) {
            best = c;
        }
    }
    best
}

/// k-means. It starts with `count` of the points as centres. Then, in every
/// round, each point goes to its nearest centre, and each centre moves to the
/// middle of its points.
pub fn centres(points: &[Vec<f32>], count: usize) -> Vec<Vec<f32>> {
    let count = count.min(points.len());
    let mut centres: Vec<Vec<f32>> =
        (0..count).map(|i| points[i * points.len() / count].clone()).collect();
    for _ in 0..ROUNDS {
        let mut groups = vec![Vec::new(); count];
        for point in points {
            groups[nearest(&centres, point)].push(point);
        }
        for (centre, group) in centres.iter_mut().zip(&groups) {
            // A centre that got no points stays where it is.
            if !group.is_empty() {
                *centre = middle(group);
            }
        }
    }
    centres
}

fn middle(group: &[&Vec<f32>]) -> Vec<f32> {
    let mut sum = vec![0.0; group[0].len()];
    for point in group {
        for (s, x) in sum.iter_mut().zip(*point) {
            *s += x;
        }
    }
    sum.iter().map(|s| s / group.len() as f32).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clouds, recall, v0};

    #[test]
    fn every_point_is_in_the_cell_of_its_nearest_centre() {
        let points = clouds(300, 2, 6, 1);
        let index = Index::build(points.clone(), 12);
        assert_eq!(index.cell_sizes().iter().sum::<usize>(), 300);
        for (cell, ids) in index.cells.iter().enumerate() {
            for &id in ids {
                assert_eq!(index.cell_of(&points[id]), cell);
            }
        }
    }

    #[test]
    fn with_all_cells_open_the_answer_is_that_of_v0() {
        let points = clouds(300, 2, 6, 1);
        let index = Index::build(points.clone(), 12);
        let exact = v0::Index::new(points);
        for query in clouds(20, 2, 6, 2) {
            assert_eq!(index.search(&query, 5, 12).hits, exact.search(&query, 5).hits);
        }
    }

    #[test]
    fn more_open_cells_find_more() {
        let mut points = clouds(640, 8, 6, 1);
        let queries = points.split_off(600);
        let index = Index::build(points.clone(), 24);
        let exact = v0::Index::new(points);
        let found = |open: usize| {
            let sum: f64 = queries
                .iter()
                .map(|q| recall(&index.search(q, 10, open).hits, &exact.search(q, 10).hits))
                .sum();
            sum / queries.len() as f64
        };
        assert!(found(1) < found(3));
        assert!(found(3) < found(24));
        assert_eq!(found(24), 1.0);
    }

    #[test]
    fn fewer_points_than_cells() {
        let index = Index::build(vec![vec![0.0], vec![9.0]], 5);
        assert_eq!(index.search(&[8.0], 1, 1).hits[0].id, 1);
    }
}
