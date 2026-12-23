//! The page of this lab runs a small copy of the four indexes in the browser.
//! `page_cases.txt` says what that copy answered to many questions (made by
//! `node tools/labs_check.mjs vector-index --write`). The real indexes have to find
//! the same points, and to look at the same number of them.

use tempfile::TempDir;
use vector_index::{around, v0, v1, v2, v3, Answer, Rng};

/// Any of the four, with the settings of one case.
enum Index {
    V0(v0::Index),
    V1(v1::Index),
    V2(v2::Index),
    V3(v3::Index, #[allow(dead_code)] TempDir),
}

struct Sizes {
    cells: usize,
    links: usize,
    width: usize,
    seed: u32,
    words: usize,
}

impl Index {
    fn build(version: &str, points: &[Vec<f32>], sizes: &Sizes) -> Self {
        match version {
            "0" => Self::V0(v0::Index::new(points.to_vec())),
            "1" => Self::V1(v1::Index::build(points.to_vec(), sizes.cells)),
            "2" => {
                let mut index = v2::Index::new(sizes.links, sizes.width, sizes.seed);
                for point in points {
                    index.add(point.clone());
                }
                Self::V2(index)
            }
            "3" => {
                let dir = tempfile::tempdir().unwrap();
                let path = dir.path().join("vectors");
                Self::V3(v3::Index::build(points, sizes.cells, 2, sizes.words, &path).unwrap(), dir)
            }
            other => panic!("there is no v{other}"),
        }
    }

    fn add(&mut self, point: Vec<f32>) {
        match self {
            Self::V0(index) => index.add(point),
            Self::V1(index) => index.add(point),
            Self::V2(index) => index.add(point),
            Self::V3(index, _) => index.add(&point).unwrap(),
        };
    }

    fn search(&self, query: &[f32], open: usize, ef: usize, again: usize) -> Answer {
        match self {
            Self::V0(index) => index.search(query, 3),
            Self::V1(index) => index.search(query, 3, open),
            Self::V2(index) => index.search(query, 3, ef),
            Self::V3(index, _) => index.search(query, 3, open, again).unwrap(),
        }
    }
}

/// `3f800000` is 1.0.
fn float(bits: &str) -> f32 {
    f32::from_bits(u32::from_str_radix(bits, 16).unwrap())
}

fn numbers(words: &[&str]) -> Vec<usize> {
    words.iter().map(|w| w.parse().unwrap()).collect()
}

#[test]
fn the_page_and_the_real_indexes_give_the_same_answers() {
    let mut texts: Vec<Vec<f32>> = Vec::new();
    let mut sizes = Sizes { cells: 0, links: 0, width: 0, seed: 0, words: 0 };
    let (mut name, mut version, mut how) = ("", "", vec![]);
    let mut index: Option<Index> = None;
    let (mut plain, mut asked) = (0, 0);

    for line in include_str!("page_cases.txt").lines().filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let (word, rest) = line.split_once(' ').unwrap();
        let words: Vec<&str> = rest.split(' ').collect();
        match word {
            "topics" => {
                let places: Vec<f64> = words.iter().map(|w| w.parse().unwrap()).collect();
                let topics: Vec<&[f64]> = places.chunks(2).collect();
                let mut rng = Rng(10);
                texts = (0..900).map(|i| around(topics[i % 6], 0.125, &mut rng)).collect();
            }
            "sizes" => {
                let n = numbers(&words);
                sizes = Sizes { cells: n[0], links: n[1], width: n[2], seed: n[3] as u32, words: n[4] };
            }
            "text" => {
                let place = vec![float(words[1]), float(words[2])];
                assert_eq!(texts[words[0].parse::<usize>().unwrap()], place, "the page has other texts");
            }
            "case" => (name, index) = (rest, None),
            "version" => (version, how) = (words[0], numbers(&words[1..])),
            "more" => {
                let until: usize = rest.parse().unwrap();
                match &mut index {
                    None => index = Some(Index::build(version, &texts[..until], &sizes)),
                    Some(index) => texts[plain..until].iter().for_each(|text| index.add(text.clone())),
                }
                plain = until;
            }
            "new" => index.as_mut().unwrap().add(vec![float(words[0]), float(words[1])]),
            "ask" => {
                let query = [float(words[0]), float(words[1])];
                let answer = index.as_ref().unwrap().search(&query, how[0], how[1], how[2]);
                let mut real = vec![answer.measured, answer.codes];
                real.extend(answer.hits.iter().map(|hit| hit.id));
                assert_eq!(real, numbers(&words[2..]), "{name}, asked at {query:?}");
                asked += 1;
            }
            other => panic!("unknown word {other}"),
        }
    }
    assert!(asked > 200, "only {asked} questions");
}
