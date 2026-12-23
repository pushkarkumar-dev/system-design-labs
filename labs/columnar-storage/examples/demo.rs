//! The same orders and the same questions for all four versions, and how many
//! bytes each of them has to read.
//! Run with: cargo run --release --example demo

use std::fs;
use std::io;

use columnar_storage::sample::{orders, shuffled};
use columnar_storage::{equal, read, read_row, write, Column, Query, Table};

const ROWS: usize = 16_000;
const GROUP_ROWS: usize = 1000;

fn show(what: &str, table: &Table) -> io::Result<()> {
    let path = std::env::temp_dir().join(format!("columnar-demo-{}", std::process::id()));
    let order_17 = Query::new(&["id", "day", "city", "amount"], &[equal("id", 17)]);
    let questions = [
        ("amount, day = 3", Query::new(&["amount"], &[equal("day", 3)])),
        ("amount, day = 3, city = Oslo", Query::new(&["amount"], &[equal("day", 3), equal("city", "Oslo")])),
        ("amount, all rows", Query::new(&["amount"], &[])),
        ("all of order 17", order_17),
    ];
    println!("\n{what}");
    for version in 0..=3 {
        write(version, table, GROUP_ROWS, &path)?;
        println!("v{version}, a file with {} bytes", fs::metadata(&path)?.len());
        for (question, query) in &questions {
            let answer = read(version, &path, query)?;
            println!(
                "  {question:<29} {:>6} rows, {:>7} bytes read, {:>2} groups opened",
                answer.table.rows(),
                answer.bytes_read,
                answer.groups_read
            );
        }
        if version == 0 {
            let Column::Numbers(ids) = table.column("id")? else { unreachable!("the id is a number") };
            let number = ids.iter().position(|id| *id == 17); // a database keeps an index for this
            let answer = read_row(&path, number.expect("there is an order 17"))?;
            println!("  order 17, at its own place     {:>6} row,  {:>7} bytes read", answer.table.rows(), answer.bytes_read);
        }
    }
    fs::remove_file(&path)
}

fn main() -> io::Result<()> {
    println!("{ROWS} orders of 32 days: id, day, city, amount. v2 and v3 make groups of {GROUP_ROWS} rows.");
    show("The orders are in the order of the days", &orders(ROWS))?;
    show("The same orders, shuffled", &shuffled(&orders(ROWS)))
}
