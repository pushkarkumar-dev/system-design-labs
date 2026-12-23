//! v3: short codes in cells (IVF-PQ).
//!
//! A vector is cut into parts. For each part there is a small list of typical
//! pieces ("words"), and the vector is written down as one number per part: the
//! word that fits best. 64 numbers of 4 bytes become 8 numbers of 1 byte.
//!
//! The codes stay in memory, sorted into cells as in v1. The whole vectors go
//! into a file. A search sorts the points of the open cells by their codes and
//! then reads only the best few whole vectors, to measure them exactly.
//!
//! What it can't see: borders (as v1), and anything the words were not made for.

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

use crate::v1::{centres, nearest};
use crate::{closest, distance, Answer, Hit, Query};

pub struct Index {
    centres: Vec<Vec<f32>>,
    /// words[part] = the typical pieces for this part of a vector
    words: Vec<Vec<Vec<f32>>>,
    /// cells[c] = the number and the code of every point in cell c
    cells: Vec<Vec<(usize, Vec<u8>)>>,
    file: File,
    count: usize,
    /// How many numbers a whole vector has.
    dim: usize,
}

impl Index {
    /// `parts` has to divide the length of the vectors. `words` is at most 256,
    /// so that a word fits into one byte.
    pub fn build(
        points: &[Vec<f32>],
        cells: usize,
        parts: usize,
        words: usize,
        path: &Path,
    ) -> io::Result<Self> {
        let dim = points[0].len();
        assert!(dim % parts == 0, "{dim} numbers can't be cut into {parts} equal parts");
        assert!((1..=256).contains(&words), "a code is one byte per part");
        let size = dim / parts;
        let words = (0..parts)
            .map(|part| {
                let pieces: Vec<Vec<f32>> =
                    points.iter().map(|p| p[part * size..][..size].to_vec()).collect();
                centres(&pieces, words)
            })
            .collect();
        let centres = centres(points, cells);
        let cells = vec![Vec::new(); centres.len()];
        let file = File::options().read(true).write(true).create(true).truncate(true).open(path)?;
        let mut index = Self { centres, words, cells, file, count: 0, dim };
        for point in points {
            index.add(point)?;
        }
        Ok(index)
    }

    /// Centres and words stay as they are, also when new points look different.
    pub fn add(&mut self, point: &[f32]) -> io::Result<usize> {
        assert_eq!(point.len(), self.dim, "vectors of different length");
        let id = self.count;
        let bytes: Vec<u8> = point.iter().flat_map(|x| x.to_le_bytes()).collect();
        self.file.seek(SeekFrom::Start((id * self.dim * 4) as u64))?;
        self.file.write_all(&bytes)?;
        let cell = nearest(&self.centres, point);
        let code = self.code(point);
        self.cells[cell].push((id, code));
        self.count += 1;
        Ok(id)
    }

    /// One byte per part: the number of the word that fits best.
    pub fn code(&self, point: &[f32]) -> Vec<u8> {
        let mut code = Vec::new();
        let size = self.dim / self.words.len();
        for (piece, words) in point.chunks(size).zip(&self.words) {
            code.push(nearest(words, piece) as u8);
        }
        code
    }

    /// `again` = how many of the best are measured a second time, with the whole vector.
    pub fn search(&self, query: &[f32], k: usize, open: usize, again: usize) -> io::Result<Answer> {
        let table = self.table(query);
        let mut query = Query::new(query);
        let mut rough = Vec::new();
        for cell in query.near(&self.centres, open) {
            for (id, code) in &self.cells[cell] {
                let dist = add_up(&table, code);
                rough.push(Hit { id: *id, dist });
            }
        }
        let codes = rough.len();
        let mut hits = Vec::new();
        for hit in closest(rough, again.max(k)) {
            let point = self.read(hit.id)?;
            hits.push(query.measure(hit.id, &point));
        }
        Ok(Answer { codes, ..query.answer(closest(hits, k)) })
    }

    /// table[part][word] = the distance from this part of the query to the word.
    /// It is made once per search. After that a code costs a few additions.
    fn table(&self, query: &[f32]) -> Vec<Vec<f32>> {
        let pieces = query.chunks(self.dim / self.words.len());
        pieces
            .zip(&self.words)
            .map(|(piece, words)| words.iter().map(|word| distance(piece, word)).collect())
            .collect()
    }

    /// One whole vector from the file.
    fn read(&self, id: usize) -> io::Result<Vec<f32>> {
        let mut bytes = vec![0; self.dim * 4];
        let mut file = &self.file;
        file.seek(SeekFrom::Start((id * bytes.len()) as u64))?;
        file.read_exact(&mut bytes)?;
        Ok(bytes.chunks(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
    }

    /// Bytes in memory: codes, numbers of the points, centres and words.
    pub fn bytes(&self) -> usize {
        let codes = self.count * (self.words.len() + size_of::<usize>());
        let words: usize = self.words.iter().flatten().map(|w| w.len() * 4).sum();
        codes + words + self.centres.len() * self.dim * 4
    }
}

/// The distance according to the code: one number from the table per part.
fn add_up(table: &[Vec<f32>], code: &[u8]) -> f32 {
    let mut dist = 0.0;
    for (part, &word) in code.iter().enumerate() {
        dist += table[part][word as usize];
    }
    dist
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clouds, recall, v0, v1};

    fn build(points: &[Vec<f32>], parts: usize, words: usize) -> Index {
        let dir = tempfile::tempdir().unwrap();
        Index::build(points, 12, parts, words, &dir.path().join("vectors")).unwrap()
    }

    #[test]
    fn the_distance_from_the_table_is_the_distance_to_the_words() {
        let points = clouds(200, 8, 5, 1);
        let index = build(&points, 4, 16);
        let query = &points[3];
        let code = index.code(&points[50]);
        let words: Vec<f32> =
            code.iter().zip(&index.words).flat_map(|(&w, words)| words[w as usize].clone()).collect();
        let dist = add_up(&index.table(query), &code);
        assert!((dist - distance(query, &words)).abs() < 1e-5);
    }

    /// Everything open and everything measured again: only then nothing is lost.
    #[test]
    fn with_all_cells_and_a_full_second_look_the_answer_is_that_of_v0() {
        let points = clouds(200, 8, 5, 1);
        let index = build(&points, 4, 16);
        let exact = v0::Index::new(points);
        for query in clouds(20, 8, 5, 2) {
            let answer = index.search(&query, 5, 12, 200).unwrap();
            assert_eq!(answer.hits, exact.search(&query, 5).hits);
        }
    }

    #[test]
    fn a_longer_code_is_more_exact() {
        let mut points = clouds(630, 16, 6, 1);
        let queries = points.split_off(600);
        let exact = v0::Index::new(points.clone());
        let found: Vec<f64> = [2, 4, 8]
            .iter()
            .map(|&parts| {
                let index = build(&points, parts, 16);
                // All cells open and no second look beyond the 10: only the code decides.
                let found = |q: &Vec<f32>| {
                    recall(&index.search(q, 10, 12, 10).unwrap().hits, &exact.search(q, 10).hits)
                };
                queries.iter().map(found).sum::<f64>()
            })
            .collect();
        assert!(found[0] < found[1] && found[1] < found[2], "{found:?}");
    }

    /// How often is the first hit the closest point? By the codes alone, then with 40
    /// of 600 points measured again.
    #[test]
    fn the_second_look_finds_the_closest_among_the_best() {
        let mut points = clouds(630, 16, 6, 1);
        let queries = points.split_off(600);
        let index = build(&points, 8, 16);
        let exact = v0::Index::new(points);
        let right = |again: usize| {
            let first = |q: &&Vec<f32>| {
                index.search(q, 1, 12, again).unwrap().hits == exact.search(q, 1).hits
            };
            queries.iter().filter(first).count()
        };
        assert!(right(1) < 15, "{} of 30", right(1));
        assert_eq!(right(40), 30);
    }

    #[test]
    fn only_the_best_few_are_read_from_the_file() {
        let points = clouds(600, 16, 6, 1);
        let answer = build(&points, 4, 16).search(&points[0], 5, 3, 20).unwrap();
        assert_eq!(answer.measured, 12 + 20);
        assert!(answer.codes > 20);
    }

    #[test]
    fn it_needs_a_fraction_of_the_memory() {
        let points = clouds(2000, 64, 10, 1);
        let index = build(&points, 8, 32);
        let whole = v1::Index::build(points, 12).bytes();
        assert!(index.bytes() * 5 < whole, "{} and {whole}", index.bytes());
    }

    #[test]
    fn a_point_that_was_added_later_is_found() {
        let mut index = build(&clouds(200, 2, 4, 1), 2, 16);
        let id = index.add(&[0.4, 0.6]).unwrap();
        assert_eq!(index.search(&[0.4, 0.6], 1, 2, 20).unwrap().hits[0], Hit { id, dist: 0.0 });
    }
}
