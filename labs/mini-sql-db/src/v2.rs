//! v2: an index.
//!
//! An index is a sorted list: for every value of a column the places of its rows.
//! "id = 4711" is one step down a tree instead of a walk through the table. When
//! the condition has no such part, or there is no index, everything runs as in v1.
//!
//! What is bad: two changes that belong together. When the second one fails, the
//! first one stays.

use std::collections::BTreeMap;

use crate::query::Query;
use crate::sql::Comparison::Equal;
use crate::sql::Condition::{self, And, Compare};
use crate::sql::Operand::{Column, Fixed};
use crate::v1::{run_from, Counter, Operator};
use crate::{Answer, Row, Table, Value};

#[derive(Debug, Default, PartialEq)]
pub struct Index {
    /// Which column this index is for.
    pub column: usize,
    /// value → the places of the rows that have it
    places: BTreeMap<Value, Vec<usize>>,
}

pub fn run(query: &Query) -> Answer {
    let part = query.condition.as_ref().and_then(|c| fixed_value(c, query.table));
    match part {
        Some((index, value)) => {
            let places = index.places_of(value);
            run_from(query, |read| Box::new(Lookup { table: query.table, places, read }), "Lookup")
        }
        None => crate::v1::run(query),
    }
}

/// Looks for a part `column = value` that has to be true and whose column has an index.
fn fixed_value<'a>(condition: &'a Condition<usize>, table: &'a Table) -> Option<(&'a Index, &'a Value)> {
    match condition {
        Compare(Column(place), Equal, Fixed(value))
        | Compare(Fixed(value), Equal, Column(place)) => {
            let index = table.index_on(*place)?;
            Some((index, value))
        }
        // One of the two is enough: the Filter above checks the other one.
        And(a, b) => fixed_value(a, table).or_else(|| fixed_value(b, table)),
        _ => None,
    }
}

/// Reads only the rows at the given places.
struct Lookup<'a> {
    table: &'a Table,
    places: &'a [usize],
    read: Counter,
}

impl Operator for Lookup<'_> {
    fn next(&mut self) -> Option<Row> {
        let (&place, rest) = self.places.split_first()?;
        self.places = rest;
        self.read.set(self.read.get() + 1);
        Some(self.table.rows[place].clone())
    }
}

impl Index {
    /// An index over the rows that are there. Later rows come in with `add`.
    pub fn build(column: usize, rows: &[Row]) -> Self {
        let mut index = Self { column, ..Self::default() };
        for (place, row) in rows.iter().enumerate() {
            index.add(row, place);
        }
        index
    }

    pub fn places_of(&self, value: &Value) -> &[usize] {
        self.places.get(value).map_or(&[], Vec::as_slice)
    }

    pub fn add(&mut self, row: &Row, place: usize) {
        let value = row[self.column].clone();
        self.places.entry(value).or_default().push(place);
    }

    /// Takes the newest row out. Its place is the last one in the list of its value.
    pub fn forget_newest(&mut self, row: &Row) {
        let value = &row[self.column];
        if let Some(places) = self.places.get_mut(value) {
            places.pop();
            if places.is_empty() {
                self.places.remove(value);
            }
        }
    }
}
