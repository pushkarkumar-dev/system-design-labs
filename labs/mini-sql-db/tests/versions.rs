//! The same query in v0, v1 and v2: always the same rows, but not the same work.

use mini_sql_db::query::{prepare, Query};
use mini_sql_db::sql::{parse, Statement};
use mini_sql_db::v3::Database;
use mini_sql_db::{v0, v1, v2, Answer};

type Run = fn(&Query) -> Answer;
const VERSIONS: [(&str, Run); 3] = [("v0", v0::run), ("v1", v1::run), ("v2", v2::run)];

/// 1,000 products in 10 cities and 100 orders. `products.id` has an index.
fn shop() -> Database {
    let mut db = Database::default();
    db.execute("CREATE TABLE products (id INT, city INT, price INT); CREATE INDEX ON products (id)").unwrap();
    db.execute("CREATE TABLE orders (product INT, pieces INT)").unwrap();
    for id in 1..=1000 {
        let price = id * 7919 % 1000;
        db.execute(&format!("INSERT INTO products VALUES ({id}, {}, {price})", id % 10)).unwrap();
    }
    for n in 1..=100 {
        db.execute(&format!("INSERT INTO orders VALUES ({}, {n})", n * 5)).unwrap();
    }
    db
}

fn ask(db: &Database, version: Run, sql: &str) -> Answer {
    let statements = parse(sql).unwrap();
    let Statement::Select(select) = &statements[0] else { panic!("{sql}") };
    version(&prepare(&db.tables, select).unwrap())
}

fn read(db: &Database, sql: &str) -> [usize; 3] {
    VERSIONS.map(|(_, version)| ask(db, version, sql).read)
}

#[test]
fn all_versions_give_the_same_rows() {
    let db = shop();
    for sql in [
        "SELECT * FROM products",
        "SELECT id FROM products WHERE city = 3 LIMIT 5",
        "SELECT id FROM products WHERE id = 42",
        "SELECT price FROM products WHERE price > 500 AND 42 = id",
        "SELECT id FROM products WHERE id = 42 OR id = 43",
        "SELECT id FROM products WHERE NOT id = 42 LIMIT 50 OFFSET 30",
        "SELECT id, price FROM products ORDER BY price DESC LIMIT 5",
        "SELECT id FROM products WHERE city = 3 ORDER BY city LIMIT 7",
        "SELECT pieces, price FROM products JOIN orders ON id = product WHERE city = 5",
        "SELECT pieces FROM products JOIN orders ON product = id WHERE id = 50 LIMIT 1",
        "SELECT * FROM products LIMIT 0",
        "SELECT * FROM products WHERE id = 5000",
        "SELECT * FROM products LIMIT 5 OFFSET 999",
    ] {
        let expected = ask(&db, v0::run, sql);
        for (name, version) in VERSIONS {
            let answer = ask(&db, version, sql);
            assert_eq!(answer.rows, expected.rows, "{name}: {sql}");
            assert_eq!(answer.columns, expected.columns, "{name}: {sql}");
        }
    }
}

#[test]
fn how_many_rows_are_read() {
    let db = shop();
    assert_eq!(read(&db, "SELECT * FROM products LIMIT 5"), [1000, 5, 5]);
    // City 3 has every tenth product, so the fifth one is number 43.
    assert_eq!(read(&db, "SELECT * FROM products WHERE city = 3 LIMIT 5"), [1000, 43, 43]);
    assert_eq!(read(&db, "SELECT * FROM products ORDER BY price LIMIT 5"), [1000, 1000, 1000]);
    assert_eq!(read(&db, "SELECT * FROM products WHERE id = 421"), [1000, 1000, 1]);
    assert_eq!(read(&db, "SELECT * FROM products WHERE price < 1000 AND id = 421"), [1000, 1000, 1]);
    // An OR can be true without the index, so all rows have to be looked at.
    assert_eq!(read(&db, "SELECT * FROM products WHERE price = 0 OR id = 421"), [1000, 1000, 1000]);
}

#[test]
fn a_join_reads_the_second_table_again_for_every_row() {
    let db = shop();
    let sql = "SELECT * FROM products JOIN orders ON id = product";
    assert_eq!(read(&db, sql), [101_000, 101_000, 101_000]);
    assert_eq!(read(&db, &format!("{sql} WHERE id = 50")), [101_000, 101_000, 101]);
}

/// Every step says how many rows it gave to the one above.
#[test]
fn the_steps_count_their_rows() {
    let db = shop();
    let steps = |version: Run| -> Vec<(String, usize)> {
        let answer = ask(&db, version, "SELECT * FROM products WHERE city = 3 LIMIT 5");
        answer.steps.into_iter().map(|step| (step.name, step.rows)).collect()
    };
    let expected = |rows: [(&str, usize); 3]| rows.map(|(name, count)| (name.to_string(), count)).to_vec();
    assert_eq!(steps(v0::run), expected([("Limit", 5), ("Filter", 100), ("Read products", 1000)]));
    assert_eq!(steps(v1::run), expected([("Limit", 5), ("Filter", 5), ("Scan products", 43)]));
}
