//! v0: everything at once.
//!
//! Every step takes a whole list of rows and makes a new one: the whole table,
//! then the rows that fit, then the same rows sorted. LIMIT cuts at the very end.
//!
//! What is bad: "give me any 5 rows" costs as much as "give me all of them".

use crate::query::Query;
use crate::{Answer, Row, Step};

pub fn run(query: &Query) -> Answer {
    let mut steps = Vec::new();
    let mut rows = query.table.rows.clone();
    let mut read = rows.len();
    let mut done = |name: &str, rows: &[Row]| {
        steps.insert(0, Step { name: name.into(), rows: rows.len() });
    };
    done(&format!("Read {}", query.table_name), &rows);

    if let Some(join) = &query.join {
        let mut pairs = Vec::new();
        for left in &rows {
            for right in &join.table.rows {
                if join.fits(left, right) {
                    pairs.push([&left[..], right].concat());
                }
            }
        }
        read += rows.len() * join.table.rows.len();
        rows = pairs;
        done(&format!("Join {}", join.name), &rows);
    }
    if let Some(condition) = &query.condition {
        rows.retain(|row| condition.is_true(row));
        done("Filter", &rows);
    }
    if let Some(order) = &query.order {
        rows.sort_by(|a, b| order.compare(a, b));
        done("Sort", &rows);
    }
    rows.drain(..query.offset.min(rows.len()));
    rows.truncate(query.limit.unwrap_or(usize::MAX));
    done("Limit", &rows);

    let wanted = |row: &Row| query.columns.iter().map(|&place| row[place].clone()).collect();
    let rows: Vec<Row> = rows.iter().map(wanted).collect();
    let message = format!("{} rows", rows.len());
    Answer { columns: query.names.clone(), rows, message, steps, read }
}
