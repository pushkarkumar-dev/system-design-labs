//! The same queries on 10,000 rows in v0, v1 and v2, a join, and an INSERT.
//!
//! cargo bench

use criterion::{criterion_group, criterion_main, Criterion};
use mini_sql_db::query::prepare;
use mini_sql_db::sql::{parse, Statement};
use mini_sql_db::v3::Database;
use mini_sql_db::{v0, v1, v2};

fn table_of(rows: i64) -> Database {
    let mut db = Database::default();
    db.execute("CREATE TABLE t (id INT, kind INT, price INT); CREATE INDEX ON t (id)").unwrap();
    for id in 0..rows {
        db.execute(&format!("INSERT INTO t VALUES ({id}, {}, {})", id % 3, id * 7919 % rows)).unwrap();
    }
    db
}

fn queries(c: &mut Criterion) {
    let mut db = table_of(10_000);
    db.execute("CREATE TABLE small (t_id INT)").unwrap();
    for n in 0..100 {
        db.execute(&format!("INSERT INTO small VALUES ({})", n * 100)).unwrap();
    }
    for (name, sql) in [
        ("limit_10", "SELECT * FROM t LIMIT 10"),
        ("filter", "SELECT id, price FROM t WHERE kind = 1"),
        ("order_by_limit_10", "SELECT id, price FROM t ORDER BY price DESC LIMIT 10"),
        ("one_id", "SELECT price FROM t WHERE id = 5000"),
        ("join_with_100_rows", "SELECT price FROM t JOIN small ON id = t_id"),
    ] {
        let statements = parse(sql).unwrap();
        let Statement::Select(select) = &statements[0] else { unreachable!() };
        let query = prepare(&db.tables, select).unwrap();
        let mut group = c.benchmark_group(name);
        group.bench_function("v0", |b| b.iter(|| v0::run(&query)));
        group.bench_function("v1", |b| b.iter(|| v1::run(&query)));
        group.bench_function("v2", |b| b.iter(|| v2::run(&query)));
        group.finish();
    }
    c.bench_function("parse_a_select", |b| {
        b.iter(|| parse("SELECT id, price FROM t WHERE kind = 1 ORDER BY price LIMIT 10").unwrap())
    });
}

fn insert(c: &mut Criterion) {
    let mut db = table_of(0);
    let mut id = 0;
    c.bench_function("insert_one_row", |b| {
        b.iter(|| {
            id += 1;
            db.execute(&format!("INSERT INTO t VALUES ({id}, 1, 5)")).unwrap()
        })
    });
}

criterion_group!(benches, queries, insert);
criterion_main!(benches);
