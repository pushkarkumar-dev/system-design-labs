//! A vector index in four versions. The points and the question are the same
//! for all of them: which `k` points are closest to this one?
//!
//! - [`v0`]: measures the distance to every point. Always right.
//! - [`v1`]: sorts the points into cells and opens only the nearest cells.
//! - [`v2`]: links every point with a few near ones and walks along the links (HNSW).
//! - [`v3`]: cells with a short code per point (IVF-PQ). The whole vectors are in
//!   a file, and only the best few are read from it.
//!
//! Every answer counts what was measured, so the versions can be compared
//! without a clock.

pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// A point and its squared distance to the query.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Hit {
    pub id: usize,
    pub dist: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Answer {
    /// The points that were found, the closest one first.
    pub hits: Vec<Hit>,
    /// How many whole vectors were compared with the query, centres included.
    pub measured: usize,
    /// How many short codes were read. Only v3 has codes.
    pub codes: usize,
}

/// The question, and how many vectors were compared with it so far.
pub struct Query<'a> {
    pub vector: &'a [f32],
    pub measured: usize,
}

impl<'a> Query<'a> {
    pub fn new(vector: &'a [f32]) -> Self {
        Self { vector, measured: 0 }
    }

    pub fn measure(&mut self, id: usize, point: &[f32]) -> Hit {
        self.measured += 1;
        Hit { id, dist: distance(self.vector, point) }
    }

    /// The numbers of the `open` closest centres.
    pub fn near(&mut self, centres: &[Vec<f32>], open: usize) -> Vec<usize> {
        let mut hits = Vec::new();
        for (cell, centre) in centres.iter().enumerate() {
            hits.push(self.measure(cell, centre));
        }
        closest(hits, open).iter().map(|hit| hit.id).collect()
    }

    pub fn answer(self, hits: Vec<Hit>) -> Answer {
        Answer { hits, measured: self.measured, codes: 0 }
    }
}

/// The squared distance. Leaving out the square root changes no order.
pub fn distance(a: &[f32], b: &[f32]) -> f32 {
    assert_eq!(a.len(), b.len(), "vectors of different length");
    a.iter().zip(b).map(|(x, y)| (x - y) * (x - y)).sum()
}

/// Sorts by distance and keeps the first `k`. Equal distances: the older point first.
pub fn closest(mut hits: Vec<Hit>, k: usize) -> Vec<Hit> {
    hits.sort_by(|a, b| a.dist.total_cmp(&b.dist).then(a.id.cmp(&b.id)));
    hits.truncate(k);
    hits
}

/// The vector scaled to length 1, or `None` if it points nowhere.
///
/// Between two of these the squared distance is 2 − 2·cosine. So the closest
/// point is also the one with the most similar direction.
pub fn unit(vector: &[f32]) -> Option<Vec<f32>> {
    let length = vector.iter().map(|x| x * x).sum::<f32>().sqrt();
    if !length.is_finite() || length == 0.0 {
        return None;
    }
    Some(vector.iter().map(|x| x / length).collect())
}

/// How many of the true neighbours were found: 1.0 is all of them.
pub fn recall(found: &[Hit], truth: &[Hit]) -> f64 {
    let hit = truth.iter().filter(|t| found.iter().any(|f| f.id == t.id)).count();
    hit as f64 / truth.len() as f64
}

/// A small random generator (mulberry32). The same seed gives the same numbers,
/// so every run builds the same index.
pub struct Rng(pub u32);

impl Rng {
    /// The next number, from 0 up to but not including 1.
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B_79F5);
        let mut t = self.0;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

/// Made-up data: `n` points in `groups` clouds. For questions that look like the
/// data, make a few more points than needed and split them off.
pub fn clouds(n: usize, dim: usize, groups: usize, seed: u32) -> Vec<Vec<f32>> {
    let mut rng = Rng(seed);
    let middles: Vec<Vec<f64>> =
        (0..groups).map(|_| (0..dim).map(|_| rng.next()).collect()).collect();
    (0..n).map(|i| around(&middles[i % groups], 0.1, &mut rng)).collect()
}

/// One point near `middle`. Four random numbers added up: most points land
/// close to the middle, few at the edge.
pub fn around(middle: &[f64], spread: f64, rng: &mut Rng) -> Vec<f32> {
    middle
        .iter()
        .map(|m| {
            let off = rng.next() + rng.next() + rng.next() + rng.next() - 2.0;
            (m + off * spread) as f32
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_distance_is_squared() {
        assert_eq!(distance(&[0.0, 0.0], &[3.0, 4.0]), 25.0);
    }

    #[test]
    #[should_panic(expected = "different length")]
    fn vectors_of_different_length_are_an_error() {
        distance(&[1.0, 2.0], &[1.0, 2.0, 3.0]);
    }

    #[test]
    fn with_length_1_the_distance_gives_the_cosine() {
        let a = unit(&[10.0, 0.0]).unwrap();
        let b = unit(&[3.0, 4.0]).unwrap();
        assert!((1.0 - distance(&a, &b) / 2.0 - 0.6).abs() < 1e-6);
        assert_eq!(unit(&[0.0, 0.0]), None);
        assert_eq!(unit(&[f32::NAN, 1.0]), None);
    }

    #[test]
    fn the_same_seed_gives_the_same_points() {
        assert_eq!(clouds(20, 3, 4, 7), clouds(20, 3, 4, 7));
        assert_ne!(clouds(20, 3, 4, 7), clouds(20, 3, 4, 8));
    }
}
