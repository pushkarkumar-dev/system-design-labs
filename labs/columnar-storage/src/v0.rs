//! # v0 — Row after row
//!
//! The whole first row, then the whole second row, and so on. Every row gets the
//! same number of bytes (short texts are filled up with zeros), and its own
//! checksum. So the place of row 17 can be worked out, and it is read alone.
//!
//! The problem: for the sum of one column, all the others are read, too. They lie
//! in between.

use std::io;

use crate::bytes::{put_row, Bytes};
use crate::file::{Block, Footer, Group, Place, Reader, Writer};
use crate::{damaged, refused, Column, Query, Table};

pub fn write(table: &Table) -> Vec<u8> {
    let widths: Vec<usize> = table.columns.iter().map(|(_, column)| width(column)).collect();
    let mut file = Writer::default();
    for row in 0..table.rows() {
        let mut bytes = Vec::new();
        for ((_, column), width) in table.columns.iter().zip(&widths) {
            let end = bytes.len() + width;
            put_row(column, row, &mut bytes);
            bytes.resize(end, 0);
        }
        file.add(&bytes);
    }
    let mut start = 0;
    let mut blocks = Vec::new();
    for width in widths {
        blocks.push(Block { place: Place { start, len: width as u64 }, min_max: None });
        start += width as u64;
    }
    let group = Group { rows: table.rows(), blocks };
    file.finish(&Footer { schema: table.pick(&[]), groups: vec![group] })
}

/// How many bytes each value of the column gets in a row.
fn width(column: &Column) -> usize {
    match column {
        Column::Numbers(_) => 8,
        Column::Texts(texts) => 4 + texts.iter().map(String::len).max().unwrap_or(0),
    }
}

pub fn read(file: &mut Reader, query: &Query) -> io::Result<Table> {
    let footer = file.footer()?;
    footer.schema.check_query(query)?;
    let (rows, length) = shape(&footer)?;
    let mut table = footer.schema.clone();
    for row in 0..rows {
        read_row(file, &footer.groups[0], row, length, &mut table)?;
    }
    table.select(query)
}

/// One row, with all its columns. Nothing else of the rows is read.
pub fn row(file: &mut Reader, number: usize) -> io::Result<Table> {
    let footer = file.footer()?;
    let (rows, length) = shape(&footer)?;
    if number >= rows {
        return Err(refused(format!("there is no row {number}")));
    }
    let mut table = footer.schema.clone();
    read_row(file, &footer.groups[0], number, length, &mut table)?;
    Ok(table)
}

fn read_row(file: &mut Reader, group: &Group, number: usize, length: u64, table: &mut Table) -> io::Result<()> {
    let start = number as u64 * length;
    let bytes = file.read(Place { start, len: length })?;
    for ((_, column), block) in table.columns.iter_mut().zip(&group.blocks) {
        let value = bytes.get(block.place.start as usize..).ok_or_else(|| damaged("a row is too short"))?;
        Bytes(value).row_into(column)?;
    }
    Ok(())
}

/// How many rows there are, and how long each one is with its checksum.
fn shape(footer: &Footer) -> io::Result<(usize, u64)> {
    let [group] = &footer.groups[..] else {
        return Err(damaged("this is not a file of v0"));
    };
    let mut length: u64 = 4;
    for block in &group.blocks {
        length = length.saturating_add(block.place.len);
    }
    Ok((group.rows, length))
}
