//! The page shows a database in the browser. Does the real one do the same?
//! `page.txt` is written by the page's own code: its table, questions with the
//! number of rows read in each version, and the two orders with a failed payment.

use mini_sql_db::query::{prepare, Query};
use mini_sql_db::sql::{parse, Statement};
use mini_sql_db::v3::Database;
use mini_sql_db::{v0, v1, v2, Answer, Value};

const CASES: &str = include_str!("page.txt");
type Run = fn(&Query) -> Answer;

fn lines(kind: &'static str) -> impl Iterator<Item = &'static str> {
    CASES.lines().filter_map(move |line| line.strip_prefix(kind)?.strip_prefix(' '))
}

#[test]
fn the_same_rows_are_read_and_given() {
    let mut db = Database::default();
    db.execute("CREATE TABLE lamps (id INT, city TEXT, price INT); CREATE INDEX ON lamps (id)").unwrap();
    for line in lines("row") {
        let part: Vec<&str> = line.split(' ').collect();
        db.execute(&format!("INSERT INTO lamps VALUES ({}, '{}', {})", part[0], part[1], part[2])).unwrap();
    }
    assert_eq!(db.tables["lamps"].rows.len(), 1000);

    let versions: [Run; 3] = [v0::run, v1::run, v2::run];
    let mut asked = 0;
    for line in lines("ask") {
        let part: Vec<&str> = line.splitn(4, ' ').collect();
        let version: usize = part[0].parse().unwrap();
        let statements = parse(part[3]).unwrap();
        let Statement::Select(select) = &statements[0] else { panic!("{line}") };
        let answer = versions[version](&prepare(&db.tables, select).unwrap());

        let ids: Vec<String> = answer.rows.iter().map(|row| row[0].to_string()).collect();
        let ids = if ids.is_empty() { "-".into() } else { ids.join(",") };
        assert_eq!((answer.read.to_string(), ids), (part[1].into(), part[2].into()), "v{version}: {}", part[3]);
        asked += 1;
    }
    assert!(asked >= 60);
}

#[test]
fn a_failed_payment_leaves_the_same_behind() {
    let mut db = Database::default();
    let mut seen = 0;
    for line in CASES.lines() {
        if line == "shop" {
            db = Database::default();
            db.execute(
                "CREATE TABLE orders (id INT, who TEXT); CREATE INDEX ON orders (id);
                 CREATE TABLE payments (order_id INT, amount INT);
                 INSERT INTO orders VALUES (1, 'Ben'), (2, 'Eli'); INSERT INTO payments VALUES (1, 20), (2, 35)",
            )
            .unwrap();
        } else if let Some(line) = line.strip_prefix("sql ") {
            let (outcome, sql) = line.split_once(' ').unwrap();
            assert_eq!(db.execute(sql).is_ok(), outcome == "ok", "{sql}");
        } else if let Some(line) = line.strip_prefix("see ") {
            let answer = db.execute("SELECT who FROM orders WHERE id = 3").unwrap();
            assert!(answer.rows.iter().all(|row| row[0] == Value::Text("Mia".into())));
            let got = [answer.rows.len(), answer.read, db.tables["orders"].rows.len(), db.tables["payments"].rows.len()];
            let expected: Vec<usize> = line.split(' ').map(|n| n.parse().unwrap()).collect();
            assert_eq!(got.to_vec(), expected, "after line {seen}");
            seen += 1;
        }
    }
    assert_eq!(seen, 3);
}
