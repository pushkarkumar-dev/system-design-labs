//! The example table of this lab: the orders of a shop, 500 on every day.

use crate::{Column, Table};

pub const CITIES: [&str; 5] = ["Berlin", "Lima", "Oslo", "Paris", "Wellington"];

/// Four columns, and each of them is different inside:
///
/// - `id`: 1, 2, 3 …, no number comes twice
/// - `day`: 500 times 1, then 500 times 2, and so on
/// - `city`: five words, mixed
/// - `amount`: 1 to 9,999 cents, in no order
pub fn orders(rows: usize) -> Table {
    let row = || 0..rows as i64;
    Table::new(vec![
        ("id", Column::Numbers(row().map(|i| i + 1).collect())),
        ("day", Column::Numbers(row().map(|i| i / 500 + 1).collect())),
        ("city", Column::Texts(row().map(|i| CITIES[(i * 7919 % 101 % 5) as usize].into()).collect())),
        ("amount", Column::Numbers(row().map(|i| i * 7919 % 9999 + 1).collect())),
    ])
}

/// The same rows in an order that has nothing to do with the days. 7919 is a
/// prime number, so its steps reach every row once.
pub fn shuffled(table: &Table) -> Table {
    let rows = table.rows();
    assert!(rows % 7919 != 0, "with this number of rows, the steps go in a circle");
    let order: Vec<usize> = (0..rows).map(|row| row * 7919 % rows).collect();
    table.pick(&order)
}
