//! # v3 — Nothing is written twice
//!
//! A column has values of one kind, and they often look alike. So there are
//! shorter ways to write them (see `blocks`):
//!
//! - a dictionary: each word once, and then a small number for every row,
//! - runs: "500 times day 3".
//!
//! No way is the best for all columns. A dictionary for numbers that are all
//! different is bigger than the numbers. So v3 tries all three for every block, and
//! keeps the shortest.
//!
//! The first byte of a block says how it was written. So v2 can read it.
//!
//! What is left: writing takes longer, and a finished file can not be changed. For
//! one new row, a new file is written.

use crate::blocks::{dictionary, plain, runs};
use crate::{v2, Column, Table};

pub use crate::v2::read;

pub fn write(table: &Table, group_rows: usize) -> Vec<u8> {
    v2::write_groups(table, group_rows, shortest)
}

fn shortest(column: &Column) -> Vec<u8> {
    let mut best = plain(column);
    for block in [dictionary(column), runs(column)] {
        if block.len() < best.len() {
            best = block;
        }
    }
    best
}
