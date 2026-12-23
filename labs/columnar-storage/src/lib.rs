//! # Columnar storage
//!
//! One table, written into a file in four ways. A question about the table mostly
//! needs few of its columns and few of its rows. So: how many bytes have to be
//! read for the answer?
//!
//! - `v0` — row after row. Good for one whole row. For one column, all is read.
//! - `v1` — column after column. An answer needs only its own columns.
//! - `v2` — the rows are cut into groups, and the file says the smallest and the
//!   biggest value of each. Groups in which nothing can fit stay closed.
//! - `v3` — a value that comes again and again is not written again and again.
//!
//! All four give the same answers. Parquet files work like v3.
//!
//! The table in memory is in `table`, and how the values of one column become
//! bytes in `blocks`. `file` has the file itself, and counts what is read.

use std::fs;
use std::io;
use std::path::Path;

pub mod blocks;
pub mod bytes;
pub mod file;
pub mod sample;
pub mod table;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

pub use table::{equal, greater, less, Column, Filter, Query, Table, Value};

/// The answer, and how much work it was.
#[derive(Debug)]
pub struct Answer {
    pub table: Table,
    /// So many groups of rows were opened. v0 and v1 have only one.
    pub groups_read: usize,
    pub bytes_read: u64,
}

/// Writes a table into a file with version 0, 1, 2 or 3. v2 and v3 cut it into
/// groups of `group_rows` rows.
///
/// The file gets its name when it is complete, so nobody can read half of it.
pub fn write(version: usize, table: &Table, group_rows: usize, path: &Path) -> io::Result<()> {
    table.check()?;
    if group_rows == 0 {
        return Err(refused("a group needs at least one row".into()));
    }
    let bytes = match version {
        0 => v0::write(table),
        1 => v1::write(table),
        2 => v2::write(table, group_rows),
        3 => v3::write(table, group_rows),
        _ => return Err(refused("there are only the versions 0 to 3".into())),
    };
    let new = path.with_extension("new");
    fs::write(&new, bytes)?;
    fs::rename(new, path)
}

/// Answers a query from a file that the same version has written.
pub fn read(version: usize, path: &Path, query: &Query) -> io::Result<Answer> {
    let mut file = file::Reader::open(path)?;
    let (table, groups_read) = match version {
        0 => (v0::read(&mut file, query)?, 1),
        1 => (v1::read(&mut file, query)?, 1),
        2 | 3 => v2::read(&mut file, query)?,
        _ => return Err(refused("there are only the versions 0 to 3".into())),
    };
    Ok(Answer { table, groups_read, bytes_read: file.bytes_read() })
}

/// The row with this number (the first one is 0), with all its columns, from a
/// file of v0. Only v0 can do that without reading whole columns.
pub fn read_row(path: &Path, number: usize) -> io::Result<Answer> {
    let mut file = file::Reader::open(path)?;
    let table = v0::row(&mut file, number)?;
    Ok(Answer { table, groups_read: 1, bytes_read: file.bytes_read() })
}

/// The caller asked for something that does not work.
pub(crate) fn refused(what: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, what)
}

pub(crate) fn damaged(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}
