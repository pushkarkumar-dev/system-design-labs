//! What is different from version to version: how many bytes an answer needs.
//! These are the numbers for the page.

use std::fs;

use columnar_storage::sample::{orders, shuffled};
use columnar_storage::{equal, greater, read, read_row, write, Answer, Column, Query, Table};
use tempfile::tempdir;

/// 16,000 orders of 32 days, in groups of 1,000 rows.
fn ask(version: usize, table: &Table, query: &Query) -> (Answer, u64) {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    write(version, table, 1000, &path).unwrap();
    (read(version, &path, query).unwrap(), fs::metadata(&path).unwrap().len())
}

fn sum(answer: &Answer) -> i64 {
    match answer.table.column("amount").unwrap() {
        Column::Numbers(numbers) => numbers.iter().sum(),
        Column::Texts(_) => unreachable!(),
    }
}

/// The amounts of day 3.
fn day_3() -> Query {
    Query::new(&["amount"], &[equal("day", 3)])
}

#[test]
fn each_version_reads_less_for_the_same_answer() {
    let table = orders(16_000);
    let mut read = Vec::new();
    for version in 0..=3 {
        let (answer, size) = ask(version, &table, &day_3());
        assert_eq!((answer.table.rows(), sum(&answer)), (500, 2_500_289), "v{version}");
        println!("v{version}: file {size}, read {}, groups {}", answer.bytes_read, answer.groups_read);
        read.push(answer.bytes_read);
        if version == 0 {
            assert_eq!(answer.bytes_read, size, "v0 reads the whole file");
        }
    }
    assert!(read[1] < read[0] / 2 && read[2] < read[1] / 10 && read[3] < read[2]);
}

#[test]
fn v2_opens_one_group_of_16_if_the_days_are_in_order_and_all_if_not() {
    let table = orders(16_000);
    assert_eq!(ask(2, &table, &day_3()).0.groups_read, 1);
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[greater("day", 30)])).0.groups_read, 1);
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[equal("day", 33)])).0.groups_read, 0);
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[])).0.groups_read, 16);

    let (answer, _) = ask(2, &shuffled(&table), &day_3());
    assert_eq!((answer.groups_read, sum(&answer)), (16, 2_500_289));
}

/// All filters must be true, so it is enough if one of them rules a group out.
#[test]
fn two_filters_open_as_few_groups_as_the_better_one() {
    let table = orders(16_000);
    let oslo = equal("city", "Oslo");
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[oslo.clone()])).0.groups_read, 16, "it is in every group");
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[oslo.clone(), equal("day", 3)])).0.groups_read, 1);
    assert_eq!(ask(2, &table, &Query::new(&["amount"], &[equal("day", 3), oslo])).0.groups_read, 1);
}

/// The footer keeps the biggest text whole. Cut to its first letters, it would be
/// smaller than the text it came from, and the group would stay closed.
#[test]
fn a_long_text_at_the_end_of_the_alphabet_is_found() {
    let cities = ["Auckland", "Wellington"].repeat(10).into_iter().map(String::from).collect();
    let table = Table::new(vec![("city", Column::Texts(cities))]);
    for version in 0..=3 {
        let (answer, _) = ask(version, &table, &Query::new(&["city"], &[equal("city", "Wellington")]));
        assert_eq!(answer.table.rows(), 10, "v{version}");
    }
}

#[test]
fn v3_writes_each_column_in_the_shortest_way() {
    let table = orders(1000);
    let bytes = |version, name: &str| {
        let one = Table { columns: table.columns.iter().filter(|(n, _)| n == name).cloned().collect() };
        ask(version, &one, &Query::new(&[name], &[])).1
    };
    for name in ["id", "amount"] {
        assert_eq!(bytes(3, name), bytes(2, name), "{name}: all different, so nothing is shorter");
    }
    println!("day {} -> {}, city {} -> {}", bytes(2, "day"), bytes(3, "day"), bytes(2, "city"), bytes(3, "city"));
    assert!(bytes(3, "day") < bytes(2, "day") / 50);
    assert!(bytes(3, "city") < bytes(2, "city") / 15);
}

/// Where the rows are together, one whole row is cheap.
#[test]
fn v0_reads_order_17_alone_and_the_others_read_whole_columns() {
    let table = orders(4000);
    let order_17 = Query::new(&["id", "day", "city", "amount"], &[equal("id", 17)]);
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    write(0, &table, 1000, &path).unwrap();
    let answer = read_row(&path, 16).unwrap();
    assert_eq!(answer.table, table.pick(&[16]));
    assert!(answer.bytes_read < 200, "{}", answer.bytes_read);
    assert!(read_row(&path, 4000).is_err());

    for version in 1..=3 {
        let (other, _) = ask(version, &table, &order_17);
        assert_eq!(other.table, answer.table, "v{version}");
        assert!(other.bytes_read > 50 * answer.bytes_read, "v{version}: {}", other.bytes_read);
    }
}
