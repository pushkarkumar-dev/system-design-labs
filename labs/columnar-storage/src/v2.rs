//! # v2 — Groups of rows, and what is in them
//!
//! The rows are cut into groups, and each group is written like the table in v1.
//! For every column of every group, the footer has the smallest and the biggest
//! value. If the days of a group go from 5 to 6, nobody has to open it for day 3.
//!
//! That works when equal values are close together, and the rows of a log or a
//! shop mostly come in the order of time. If the rows are in no order, every group
//! has small and big values, and all of them are opened.
//!
//! The problem: the same city is written thousands of times.

use std::cmp::Ordering;
use std::io;

use crate::blocks::plain;
use crate::file::{Block, Footer, Group, Reader, Writer};
use crate::v1::read_group;
use crate::{Column, Filter, Query, Table, Value};

pub fn write(table: &Table, group_rows: usize) -> Vec<u8> {
    write_groups(table, group_rows, plain)
}

/// v3 writes its files with this, too. Only its blocks are different.
pub fn write_groups(table: &Table, group_rows: usize, encode: fn(&Column) -> Vec<u8>) -> Vec<u8> {
    let mut file = Writer::default();
    let mut groups = Vec::new();
    let rows: Vec<usize> = (0..table.rows()).collect();
    for rows in rows.chunks(group_rows) {
        let mut blocks = Vec::new();
        for (_, column) in &table.pick(rows).columns {
            let place = file.add(&encode(column));
            blocks.push(Block { place, min_max: column.min_max() });
        }
        groups.push(Group { rows: rows.len(), blocks });
    }
    file.finish(&Footer { schema: table.pick(&[]), groups })
}

/// The answer, and how many groups were opened for it.
pub fn read(file: &mut Reader, query: &Query) -> io::Result<(Table, usize)> {
    let footer = file.footer()?;
    footer.schema.check_query(query)?;
    let mut answer = footer.schema.select(query)?; // it has no rows yet
    let mut opened = 0;
    for group in &footer.groups {
        if nothing_fits(&footer, group, query) {
            continue;
        }
        let table = read_group(file, &footer, group, query)?;
        answer.append(table.select(query)?);
        opened += 1;
    }
    Ok((answer, opened))
}

/// All filters must be true for a row. So one that can not be true is enough.
fn nothing_fits(footer: &Footer, group: &Group, query: &Query) -> bool {
    for filter in &query.filters {
        let block = footer.block(group, &filter.column);
        if let Some((min, max)) = block.and_then(|block| block.min_max.as_ref()) {
            if rules_out(filter, min, max) {
                return true;
            }
        }
    }
    false
}

/// Can no value from `min` to `max` pass this filter?
fn rules_out(filter: &Filter, min: &Value, max: &Value) -> bool {
    let value = &filter.value;
    match filter.is {
        Ordering::Less => min >= value,
        Ordering::Equal => value < min || value > max,
        Ordering::Greater => max <= value,
    }
}
