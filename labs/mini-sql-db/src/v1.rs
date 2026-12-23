//! v1: one row at a time (the "Volcano" model).
//!
//! The steps form a chain. The top one asks the one below for a row, that one
//! asks further down, and a single row comes back up. LIMIT stops asking when it
//! has enough, so nobody below does any work for rows that nobody wants.
//!
//! Sorting can't work like that: the smallest row may be the last one. A Sort
//! asks for everything before it gives away its first row.
//!
//! What is bad: "the row with id 4711" still starts at the first row.

use std::cell::Cell;
use std::rc::Rc;

use crate::query::{Join, Order, Query};
use crate::sql::Condition;
use crate::{Answer, Row, Step, Table};

/// One step of a query.
pub trait Operator {
    /// The next row, or `None` when there are no more.
    fn next(&mut self) -> Option<Row>;
}

type Input<'a> = Box<dyn Operator + 'a>;
/// How many rows went by. The steps count while they run.
pub type Counter = Rc<Cell<usize>>;

pub fn run(query: &Query) -> Answer {
    run_from(query, |read| Box::new(Scan { table: query.table, at: 0, read }), "Scan")
}

/// Puts the steps on top of each other and asks the top one until it has no more.
/// `bottom` makes the first step: it reads the rows of the table.
pub fn run_from<'a>(query: &'a Query, bottom: impl FnOnce(Counter) -> Input<'a>, name: &str) -> Answer {
    let read = Counter::default();
    let mut counted = Vec::new();
    let mut count = |name: String, step: Input<'a>| -> Input<'a> {
        let rows = Counter::default();
        counted.push((name, rows.clone()));
        Box::new(Counted { step, rows })
    };

    let scan = format!("{name} {}", query.table_name);
    let mut top = count(scan, bottom(read.clone()));
    if let Some(join) = &query.join {
        let step = NestedLoop { input: top, join, left: None, at: 0, read: read.clone() };
        top = count(format!("Join {}", join.name), Box::new(step));
    }
    if let Some(condition) = &query.condition {
        top = count("Filter".into(), filter(top, condition));
    }
    if let Some(order) = &query.order {
        top = count("Sort".into(), sort(top, order));
    }
    top = count("Limit".into(), limit(top, query));

    let mut rows = Vec::new();
    while let Some(row) = top.next() {
        rows.push(query.columns.iter().map(|&place| row[place].clone()).collect());
    }
    drop(top);
    let steps = counted.into_iter().rev().map(|(name, rows)| Step { name, rows: rows.get() }).collect();
    Answer { columns: query.names.clone(), message: format!("{} rows", rows.len()), rows, steps, read: read.get() }
}

fn filter<'a>(input: Input<'a>, condition: &'a Condition<usize>) -> Input<'a> {
    Box::new(Filter { input, condition })
}

fn sort<'a>(input: Input<'a>, order: &'a Order) -> Input<'a> {
    Box::new(Sort { input, order, sorted: None })
}

fn limit<'a>(input: Input<'a>, query: &Query) -> Input<'a> {
    let left = query.limit.unwrap_or(usize::MAX);
    Box::new(Limit { input, skip: query.offset, left })
}

/// Reads the table from the first row to the last.
struct Scan<'a> {
    table: &'a Table,
    at: usize,
    read: Counter,
}

impl Operator for Scan<'_> {
    fn next(&mut self) -> Option<Row> {
        let row = self.table.rows.get(self.at)?;
        self.at += 1;
        self.read.set(self.read.get() + 1);
        Some(row.clone())
    }
}

/// Lets a row through if the condition is true for it.
struct Filter<'a> {
    input: Input<'a>,
    condition: &'a Condition<usize>,
}

impl Operator for Filter<'_> {
    fn next(&mut self) -> Option<Row> {
        loop {
            let row = self.input.next()?;
            if self.condition.is_true(&row) {
                return Some(row);
            }
        }
    }
}

/// Leaves out the first `skip` rows and lets `left` rows through.
struct Limit<'a> {
    input: Input<'a>,
    skip: usize,
    left: usize,
}

impl Operator for Limit<'_> {
    fn next(&mut self) -> Option<Row> {
        while self.skip > 0 {
            self.skip -= 1;
            self.input.next()?;
        }
        if self.left == 0 {
            return None;
        }
        self.left -= 1;
        self.input.next()
    }
}

/// Collects all rows when it is asked for the first one.
struct Sort<'a> {
    input: Input<'a>,
    order: &'a Order,
    sorted: Option<std::vec::IntoIter<Row>>,
}

impl Operator for Sort<'_> {
    fn next(&mut self) -> Option<Row> {
        if self.sorted.is_none() {
            let mut rows = Vec::new();
            while let Some(row) = self.input.next() {
                rows.push(row);
            }
            rows.sort_by(|a, b| self.order.compare(a, b));
            self.sorted = Some(rows.into_iter());
        }
        self.sorted.as_mut()?.next()
    }
}

/// Goes through the whole second table for every row of the first.
struct NestedLoop<'a> {
    input: Input<'a>,
    join: &'a Join<'a>,
    /// The row of the first table that is looking for partners.
    left: Option<Row>,
    at: usize,
    read: Counter,
}

impl Operator for NestedLoop<'_> {
    fn next(&mut self) -> Option<Row> {
        let rows = &self.join.table.rows;
        loop {
            let left = match self.left.take() {
                Some(row) => row,
                None => {
                    self.at = 0;
                    self.input.next()?
                }
            };
            while let Some(right) = rows.get(self.at) {
                self.at += 1;
                self.read.set(self.read.get() + 1);
                if self.join.fits(&left, right) {
                    let pair = [&left[..], right].concat();
                    self.left = Some(left);
                    return Some(pair);
                }
            }
        }
    }
}

/// Any step, with a counter for the rows that it gives away.
struct Counted<'a> {
    step: Input<'a>,
    rows: Counter,
}

impl Operator for Counted<'_> {
    fn next(&mut self) -> Option<Row> {
        let row = self.step.next()?;
        self.rows.set(self.rows.get() + 1);
        Some(row)
    }
}
