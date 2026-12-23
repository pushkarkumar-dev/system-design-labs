//! Break all four versions in the same ways, and count what is left.
//!
//! Eight records are in the tree. The ninth one splits a leaf, so three pages
//! change: the left half, the right half and the parent. The power fails while
//! they are written.
//!
//! The disk is simulated (`btree_kv::disk::Sim`), the trees on it are the real ones.
//!
//! Run with: cargo run --example crash

use std::io;

use btree_kv::disk::{Sim, Step};
use btree_kv::tree::Tree;
use btree_kv::{v0, v1, v2, v3};

const PAGE: usize = 64;
const OLD: [&str; 8] = ["10", "20", "30", "40", "50", "60", "70", "80"];

type Open = fn(&Sim) -> io::Result<Box<dyn Tree>>;
type Crash = fn(&Sim) -> Sim;

const VERSIONS: [(&str, Open); 4] = [
    ("v0", |_| Ok(Box::new(v0::BTree::new(PAGE)))),
    ("v1", |sim| Ok(Box::new(v1::BTree::on(sim.file("tree"), PAGE)?))),
    ("v2", |sim| Ok(Box::new(v2::BTree::on(sim.file("tree"), sim.file("log"), PAGE)?))),
    ("v3", |sim| Ok(Box::new(v3::BTree::on(sim.file("tree"), sim.file("log"), PAGE)?))),
];

/// How many of the eight old records a search finds, and how many a range.
fn left(disk: &Sim, open: Open) -> String {
    let tree = match open(disk) {
        Ok(tree) => tree,
        Err(e) => return e.to_string(),
    };
    let found = OLD.iter().filter(|key| matches!(tree.get(key.as_bytes()), Ok(Some(_)))).count();
    let range = match tree.range(b"10", b"80") {
        Ok(records) => records.len().to_string(),
        Err(e) => e.to_string(),
    };
    format!("{found} / {range}")
}

/// The number of steps until the n-th page of the tree is written.
fn until_page(sim: &Sim, n: usize) -> usize {
    let is_page = |step: &Step| matches!(step, Step::Write { file: "tree", .. });
    let writes = sim.steps().iter().enumerate().filter(|(_, step)| is_page(step)).map(|(i, _)| i + 1).nth(n - 1);
    writes.unwrap_or(0) // v0 writes nothing
}

fn main() -> io::Result<()> {
    println!("What is left of eight old records: found by a search / by a range\n");
    println!("{:<34}{:<8}{:<30}{:<8}v3", "", "v0", "v1", "v2");
    let rows: [(&str, Crash); 4] = [
        ("stop the program after the insert", |sim| sim.kill(sim.steps().len())),
        ("power cut after page 1 of 3", |sim| sim.power_cut(until_page(sim, 1), |_| usize::MAX)),
        ("power cut after page 2 of 3", |sim| sim.power_cut(until_page(sim, 2), |_| usize::MAX)),
        ("power cut in the middle of page 1", |sim| sim.power_cut(until_page(sim, 1), |i| match sim.steps()[i] {
            Step::Write { file: "tree", .. } => 30, // 30 of the 64 bytes are new
            _ => usize::MAX,
        })),
    ];
    for (event, crash) in rows {
        print!("{event:<34}");
        for (name, open) in VERSIONS {
            let sim = Sim::default();
            let mut tree = open(&sim)?;
            for key in OLD {
                tree.insert(key.as_bytes(), b"old")?;
            }
            sim.settle();
            tree.insert(b"90", b"new")?;
            print!("{:<1$}", left(&crash(&sim), open), if name == "v1" { 30 } else { 8 });
        }
        println!();
    }
    Ok(())
}
