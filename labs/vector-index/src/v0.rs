//! v0: look at every point.
//!
//! The answer is always right. But the work grows with the data: twice as many
//! points, twice as many distances for every single question.

use crate::{closest, Answer, Query};

#[derive(Default)]
pub struct Index {
    points: Vec<Vec<f32>>,
}

impl Index {
    pub fn new(points: Vec<Vec<f32>>) -> Self {
        Self { points }
    }

    /// The number of a point is its place in the list.
    pub fn add(&mut self, point: Vec<f32>) -> usize {
        self.points.push(point);
        self.points.len() - 1
    }

    pub fn search(&self, query: &[f32], k: usize) -> Answer {
        let mut query = Query::new(query);
        let mut hits = Vec::new();
        let points = self.points.iter();
        for (id, point) in points.enumerate() {
            hits.push(query.measure(id, point));
        }
        query.answer(closest(hits, k))
    }

    /// Bytes in memory.
    pub fn bytes(&self) -> usize {
        self.points.iter().map(|p| p.len() * 4).sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clouds, Hit};

    #[test]
    fn finds_the_closest_points_in_order() {
        let index = Index::new(vec![vec![0.0, 0.0], vec![5.0, 0.0], vec![2.0, 0.0]]);
        let answer = index.search(&[1.5, 0.0], 2);
        assert_eq!(answer.hits, [Hit { id: 2, dist: 0.25 }, Hit { id: 0, dist: 2.25 }]);
    }

    #[test]
    fn twice_as_many_points_are_twice_as_many_distances() {
        for n in [500, 1000] {
            let index = Index::new(clouds(n, 2, 5, 1));
            assert_eq!(index.search(&[0.5, 0.5], 10).measured, n);
        }
    }

    #[test]
    fn an_empty_index_has_no_answer() {
        assert!(Index::default().search(&[1.0], 3).hits.is_empty());
    }

    #[test]
    fn equal_distances_come_in_the_order_of_arrival() {
        let mut index = Index::default();
        for _ in 0..3 {
            index.add(vec![1.0, 1.0]);
        }
        let ids: Vec<_> = index.search(&[0.0, 0.0], 3).hits.iter().map(|h| h.id).collect();
        assert_eq!(ids, [0, 1, 2]);
    }
}
