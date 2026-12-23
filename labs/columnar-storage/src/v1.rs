//! # v1 — Column after column
//!
//! All the days, then all the cities, then all the amounts. The footer says where
//! each column is. A query jumps to its own columns, and the rest of the file is
//! never read.
//!
//! The problem: a query that needs a few rows still reads its columns from the
//! first row to the last.

use std::io;

use crate::blocks::{decode, plain};
use crate::file::{Block, Footer, Group, Reader, Writer};
use crate::{refused, Query, Table};

pub fn write(table: &Table) -> Vec<u8> {
    let mut file = Writer::default();
    let mut blocks = Vec::new();
    for (_, column) in &table.columns {
        let place = file.add(&plain(column));
        blocks.push(Block { place, min_max: None });
    }
    let group = Group { rows: table.rows(), blocks };
    file.finish(&Footer { schema: table.pick(&[]), groups: vec![group] })
}

pub fn read(file: &mut Reader, query: &Query) -> io::Result<Table> {
    let footer = file.footer()?;
    footer.schema.check_query(query)?;
    let [group] = &footer.groups[..] else {
        return Err(refused("the rows are in groups, v2 can read this file".into()));
    };
    let table = read_group(file, &footer, group, query)?;
    table.select(query)
}

/// Reads the columns that the query needs, and no others.
pub fn read_group(file: &mut Reader, footer: &Footer, group: &Group, query: &Query) -> io::Result<Table> {
    let mut table = Table::default();
    for ((name, column), block) in footer.schema.columns.iter().zip(&group.blocks) {
        if query.needs(name) {
            let bytes = file.read(block.place)?;
            let column = decode(&bytes, column, group.rows)?;
            table.columns.push((name.clone(), column));
        }
    }
    Ok(table)
}
