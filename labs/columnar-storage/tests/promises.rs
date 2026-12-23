//! What every version promises, checked on the four of them with the same tables
//! and the same queries.

use std::cmp::Ordering;
use std::fs;
use std::io::ErrorKind;

use columnar_storage::sample::{orders, shuffled};
use columnar_storage::{equal, greater, less, read, write, Column, Filter, Query, Table, Value};
use tempfile::tempdir;

/// Numbers that look random and are the same in every run.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    /// A few values that are close together, so that filters often hit the edge
    /// of a group.
    fn number(&mut self) -> i64 {
        self.roll(12) as i64 - 6
    }

    fn text(&mut self) -> String {
        ["", "a", "ab", "abc", "abd", "b", "\u{e9}", "\u{1f600}"][self.roll(8)].into()
    }

    /// Two columns of numbers and two of texts. Every second one is sorted.
    fn table(&mut self) -> Table {
        let rows = self.roll(40);
        let mut numbers = [vec![], vec![]].map(|_: Vec<i64>| (0..rows).map(|_| self.number()).collect::<Vec<_>>());
        let mut texts = [vec![], vec![]].map(|_: Vec<i64>| (0..rows).map(|_| self.text()).collect::<Vec<_>>());
        numbers[0].sort();
        texts[0].sort();
        let [n, m] = numbers.map(Column::Numbers);
        let [t, u] = texts.map(Column::Texts);
        Table::new(vec![("n", n), ("m", m), ("t", t), ("u", u)])
    }

    fn query(&mut self) -> Query {
        let mut filters = Vec::new();
        for _ in 0..self.roll(3) {
            let column = ["n", "m", "t", "u"][self.roll(4)];
            let value = match column {
                "n" | "m" => Value::Number(self.number()),
                _ => Value::Text(self.text()),
            };
            let is = [Ordering::Less, Ordering::Equal, Ordering::Greater][self.roll(3)];
            filters.push(Filter { column: column.into(), is, value });
        }
        let columns: Vec<&str> = (0..1 + self.roll(3)).map(|_| ["n", "m", "t", "u"][self.roll(4)]).collect();
        Query::new(&columns, &filters)
    }
}

/// The answer without any file: look at every row.
fn expected(table: &Table, query: &Query) -> Vec<Vec<Value>> {
    let value = |name: &str, row: usize| match table.column(name).unwrap() {
        Column::Numbers(numbers) => Value::Number(numbers[row]),
        Column::Texts(texts) => Value::Text(texts[row].clone()),
    };
    let fits = |row: &usize| query.filters.iter().all(|f| value(&f.column, *row).cmp(&f.value) == f.is);
    let rows = (0..table.rows()).filter(fits);
    rows.map(|row| query.columns.iter().map(|name| value(name, row)).collect()).collect()
}

fn rows(table: &Table) -> Vec<Vec<Value>> {
    let columns = table.columns.iter().map(|(_, column)| match column {
        Column::Numbers(numbers) => numbers.iter().copied().map(Value::Number).collect::<Vec<_>>(),
        Column::Texts(texts) => texts.iter().cloned().map(Value::Text).collect(),
    });
    let columns: Vec<_> = columns.collect();
    (0..table.rows()).map(|row| columns.iter().map(|column| column[row].clone()).collect()).collect()
}

#[test]
fn every_version_gives_the_same_answers_as_looking_at_every_row() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("table");
    for seed in 1..=60 {
        let mut dice = Dice(seed);
        let table = dice.table();
        let group_rows = 1 + dice.roll(12);
        for version in 0..=3 {
            write(version, &table, group_rows, &path).unwrap();
            for _ in 0..10 {
                let query = dice.query();
                let answer = read(version, &path, &query).unwrap();
                assert_eq!(rows(&answer.table), expected(&table, &query), "v{version}, seed {seed}, {query:?}");
                let names: Vec<_> = answer.table.columns.iter().map(|(name, _)| name).collect();
                assert_eq!(names, query.columns.iter().collect::<Vec<_>>());
            }
        }
    }
}

#[test]
fn a_mistake_in_the_query_is_an_error_in_every_version() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    let wrong = [
        Query::new(&["price"], &[]),
        Query::new(&["amount"], &[equal("price", 3)]),
        Query::new(&["amount"], &[equal("day", "3")]),
        Query::new(&["amount"], &[equal("city", 3), equal("day", 99)]),
        Query::new(&[], &[equal("day", 3)]),
    ];
    for table in [orders(0), orders(50)] {
        for version in 0..=3 {
            write(version, &table, 10, &path).unwrap();
            for query in &wrong {
                assert_eq!(read(version, &path, query).unwrap_err().kind(), ErrorKind::InvalidInput, "{query:?}");
            }
        }
    }
}

#[test]
fn a_table_that_makes_no_sense_is_not_written() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("table");
    let numbers = |rows: i64| Column::Numbers((0..rows).collect());
    for table in [
        Table::new(vec![("a", numbers(3)), ("b", numbers(2))]),
        Table::new(vec![("a", numbers(3)), ("a", numbers(3))]),
    ] {
        for version in 0..=3 {
            assert_eq!(write(version, &table, 10, &path).unwrap_err().kind(), ErrorKind::InvalidInput);
        }
    }
    assert!(write(2, &orders(10), 0, &path).is_err(), "groups without rows");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
}

/// A program that dies while it writes, or a download that stops.
#[test]
fn a_file_that_is_not_complete_is_an_error() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    for version in 0..=3 {
        write(version, &orders(8), 4, &path).unwrap();
        let bytes = fs::read(&path).unwrap();
        for len in 0..bytes.len() {
            fs::write(&path, &bytes[..len]).unwrap();
            let error = read(version, &path, &Query::new(&["amount"], &[])).unwrap_err();
            assert_eq!(error.kind(), ErrorKind::InvalidData, "v{version}, cut after {len}");
        }
    }
}

/// Damage in a part that is not read is not noticed, and then it does no harm.
#[test]
fn a_damaged_byte_is_never_a_wrong_answer() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    let table = orders(8);
    let query = Query::new(&["amount"], &[less("id", 6), greater("id", 2)]);
    for version in 0..=3 {
        write(version, &table, 4, &path).unwrap();
        let bytes = fs::read(&path).unwrap();
        let mut noticed = 0;
        for i in 0..bytes.len() {
            let mut hurt = bytes.clone();
            hurt[i] ^= 0x41;
            fs::write(&path, &hurt).unwrap();
            match read(version, &path, &query) {
                Ok(answer) => assert_eq!(rows(&answer.table), expected(&table, &query), "v{version}, byte {i}"),
                Err(_) => noticed += 1,
            }
        }
        assert!(version > 0 || noticed == bytes.len(), "v0 reads everything");
        assert!(noticed > 0);
    }
}

#[test]
fn an_old_file_stays_until_the_new_one_is_complete() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("orders");
    write(3, &orders(20), 5, &path).unwrap();
    fs::write(dir.path().join("orders.new"), b"half of a fi").unwrap(); // the program died here
    let query = Query::new(&["id"], &[]);
    assert_eq!(read(3, &path, &query).unwrap().table.rows(), 20);
    write(3, &shuffled(&orders(30)), 5, &path).unwrap();
    assert_eq!(read(3, &path, &query).unwrap().table.rows(), 30);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}
