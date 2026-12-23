//! The page counts bytes in JavaScript (src/live/labs/columnar-storage/file.js).
//! Here the real code writes the same files and is asked the same questions.

use columnar_storage::sample::{orders, shuffled};
use columnar_storage::{equal, read, read_row, write, Column, Query, Table};
use tempfile::tempdir;

fn query(question: &str) -> Query {
    match question {
        "sum" => Query::new(&["amount"], &[]),
        "day3" => Query::new(&["amount"], &[equal("day", 3)]),
        _ => Query::new(&["id", "day", "city", "amount"], &[equal("id", 17)]),
    }
}

/// The same 4,000 orders in the three orders that the page knows.
fn table(data: &str) -> Table {
    let sorted = orders(4000);
    match data {
        "sorted" => sorted,
        "shuffled" => shuffled(&sorted),
        _ => {
            // order 1041, of day 3, comes after all the others
            let mut rows: Vec<usize> = (0..4000).filter(|row| *row != 1040).collect();
            rows.push(1040);
            sorted.pick(&rows)
        }
    }
}

fn numbers<'a>(table: &'a Table, name: &str) -> &'a [i64] {
    match table.column(name).unwrap() {
        Column::Numbers(numbers) => numbers,
        Column::Texts(_) => unreachable!("this column has numbers"),
    }
}

#[test]
fn the_page_counts_as_the_code_does() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    let mut cases = 0;
    for line in include_str!("page_cases.txt").lines().filter(|line| !line.starts_with('#')) {
        let parts: Vec<&str> = line.split(' ').collect();
        let (data, version, question) = (parts[0], parts[1].parse::<usize>().unwrap(), parts[2]);
        let table = table(data);
        write(version, &table, 1000, &path).unwrap();
        let answer = if version == 0 && question == "order17" {
            let place = numbers(&table, "id").iter().position(|id| *id == 17).unwrap();
            read_row(&path, place).unwrap()
        } else {
            read(version, &path, &query(question)).unwrap()
        };
        let sum: i64 = numbers(&answer.table, "amount").iter().sum();
        let size = std::fs::metadata(&path).unwrap().len();
        let found = [answer.bytes_read, answer.table.rows() as u64, sum as u64, answer.groups_read as u64, size];
        let expected: Vec<u64> = parts[3..].iter().map(|part| part.parse().unwrap()).collect();
        assert_eq!(found.to_vec(), expected, "{line}");
        cases += 1;
    }
    assert_eq!(cases, 36);
}
