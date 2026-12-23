//! SQL from the outside: text in, rows out.

use mini_sql_db::v3::Database;
use mini_sql_db::{Row, SqlError, Value};

fn db(setup: &str) -> Database {
    let mut db = Database::default();
    db.execute(setup).unwrap();
    db
}

fn int(n: i64) -> Value {
    Value::Int(n)
}

fn text(t: &str) -> Value {
    Value::Text(t.into())
}

/// The first column of every row.
fn first(rows: Vec<Row>) -> Vec<Value> {
    rows.into_iter().map(|mut row| row.remove(0)).collect()
}

/// A table `t` with the numbers 1 to `n`.
fn numbers(n: i64) -> Database {
    let mut db = db("CREATE TABLE t (n INT)");
    for i in 1..=n {
        db.execute(&format!("INSERT INTO t VALUES ({i})")).unwrap();
    }
    db
}

// ── CREATE, INSERT, SELECT ──────────────────────────────────────────────────

#[test]
fn create_table_creates_columns() {
    let db = db("CREATE TABLE products (id INT, name TEXT, price INT)");
    assert_eq!(db.tables["products"].columns.len(), 3);
}

#[test]
fn insert_and_select_star() {
    let mut db = db("CREATE TABLE t (id INT, label TEXT); INSERT INTO t (id, label) VALUES (1, 'alpha'), (2, 'beta')");
    let answer = db.execute("SELECT * FROM t").unwrap();
    assert_eq!(answer.columns, ["id", "label"]);
    assert_eq!(answer.rows, [[int(1), text("alpha")], [int(2), text("beta")]]);
}

#[test]
fn select_with_eq_where() {
    let mut db = db("CREATE TABLE employees (id INT, dept TEXT, salary INT);
        INSERT INTO employees (id, dept, salary) VALUES (1, 'eng', 120), (2, 'mkt', 90), (3, 'eng', 110)");
    let answer = db.execute("SELECT id, salary FROM employees WHERE dept = 'eng'").unwrap();
    assert_eq!(answer.columns, ["id", "salary"]);
    assert_eq!(answer.rows, [[int(1), int(120)], [int(3), int(110)]]);
}

#[test]
fn select_with_gt_where() {
    let mut db = db("CREATE TABLE scores (player TEXT, score INT);
        INSERT INTO scores (player, score) VALUES ('a', 10), ('b', 50), ('c', 30), ('d', 70)");
    let answer = db.execute("SELECT player FROM scores WHERE score > 40").unwrap();
    assert_eq!(first(answer.rows), [text("b"), text("d")]);
}

#[test]
fn a_text_with_a_number_fits_into_a_column_of_numbers() {
    let mut db = db("CREATE TABLE t (n INT); INSERT INTO t (n) VALUES ('100')");
    assert_eq!(db.execute("SELECT * FROM t").unwrap().rows, [[int(100)]]);
}

#[test]
fn unknown_names_are_errors() {
    let mut db = db("CREATE TABLE t (id INT)");
    assert_eq!(db.execute("SELECT ghost FROM t"), Err(SqlError::ColumnNotFound("ghost".into())));
    assert_eq!(db.execute("SELECT * FROM phantom"), Err(SqlError::TableNotFound("phantom".into())));
}

#[test]
fn multi_condition_where_and() {
    let mut db = db("CREATE TABLE t (a INT, b INT); INSERT INTO t (a, b) VALUES (1, 10), (2, 20), (1, 30)");
    let answer = db.execute("SELECT b FROM t WHERE a = 1 AND b > 15").unwrap();
    assert_eq!(answer.rows, [[int(30)]]);
}

#[test]
fn rows_with_null_are_found_only_by_is_null() {
    let mut db = db("CREATE TABLE t (id INT, score INT); INSERT INTO t VALUES (1, 5), (2, NULL), (3, 7)");
    let mut ids = |sql: &str| first(db.execute(sql).unwrap().rows);
    assert_eq!(ids("SELECT id FROM t WHERE score = 5"), [int(1)]);
    assert_eq!(ids("SELECT id FROM t WHERE NOT score = 5"), [int(3)]);
    assert_eq!(ids("SELECT id FROM t WHERE score = NULL"), []);
    assert_eq!(ids("SELECT id FROM t WHERE score IS NULL"), [int(2)]);
}

#[test]
fn an_insert_with_a_bad_row_adds_nothing() {
    let mut db = db("CREATE TABLE t (n INT)");
    assert!(db.execute("INSERT INTO t VALUES (1), ('two'), (3)").is_err());
    assert!(db.execute("SELECT * FROM t").unwrap().rows.is_empty());
}

// ── JOIN, ORDER BY, LIMIT, OFFSET ───────────────────────────────────────────

fn users_and_orders() -> Database {
    db("CREATE TABLE users (id INT, name TEXT);
        CREATE TABLE orders (id INT, uid INT, total INT);
        INSERT INTO users VALUES (1, 'alice'), (2, 'bob'), (NULL, 'nobody');
        INSERT INTO orders VALUES (100, 1, 50), (101, 2, 75), (102, 1, 25), (103, NULL, 9)")
}

#[test]
fn join_two_tables() {
    let mut db = users_and_orders();
    for on in ["users.id = orders.uid", "orders.uid = users.id", "users.id = uid"] {
        let answer = db.execute(&format!("SELECT name, total FROM users INNER JOIN orders ON {on}")).unwrap();
        let expected = [[text("alice"), int(50)], [text("alice"), int(25)], [text("bob"), int(75)]];
        assert_eq!(answer.rows, expected, "{on}");
    }
}

#[test]
fn a_join_keeps_columns_with_the_same_name_apart() {
    let mut db = users_and_orders();
    let answer = db.execute("SELECT * FROM users JOIN orders ON users.id = uid WHERE users.id = 2").unwrap();
    assert_eq!(answer.columns, ["id", "name", "id", "uid", "total"]);
    assert_eq!(answer.rows, [[int(2), text("bob"), int(101), int(2), int(75)]]);
    assert!(db.execute("SELECT * FROM users JOIN orders ON users.id = uid WHERE id = 2").is_err());
}

#[test]
fn order_by_descending() {
    let mut db = db("CREATE TABLE t (v INT); INSERT INTO t VALUES (5), (2), (NULL), (8), (1)");
    let mut sorted = |order: &str| first(db.execute(&format!("SELECT v FROM t ORDER BY v {order}")).unwrap().rows);
    assert_eq!(sorted("DESC"), [Value::Null, int(8), int(5), int(2), int(1)]);
    assert_eq!(sorted("ASC"), [int(1), int(2), int(5), int(8), Value::Null]);
}

#[test]
fn order_by_a_column_that_is_not_selected() {
    let mut db = db("CREATE TABLE t (id INT, v INT); INSERT INTO t VALUES (1, 30), (2, 10), (3, 20)");
    assert_eq!(first(db.execute("SELECT id FROM t ORDER BY v").unwrap().rows), [int(2), int(3), int(1)]);
}

#[test]
fn limit_and_offset() {
    let mut db = numbers(20);
    assert_eq!(db.execute("SELECT n FROM t LIMIT 5").unwrap().rows.len(), 5);
    assert_eq!(first(db.execute("SELECT n FROM t ORDER BY n LIMIT 2 OFFSET 3").unwrap().rows), [int(4), int(5)]);
    assert!(db.execute("SELECT n FROM t LIMIT 5 OFFSET 30").unwrap().rows.is_empty());
    assert!(db.execute("SELECT n FROM t LIMIT 0").unwrap().rows.is_empty());
}

// ── Indexes and transactions ────────────────────────────────────────────────

#[test]
fn an_index_finds_old_and_new_rows() {
    let mut db = numbers(50);
    db.execute("CREATE INDEX ON t (n)").unwrap();
    db.execute("INSERT INTO t VALUES (51), (7)").unwrap();
    assert_eq!(db.execute("SELECT n FROM t WHERE n = 51").unwrap().rows, [[int(51)]]);
    assert_eq!(db.execute("SELECT n FROM t WHERE n = 7").unwrap().rows.len(), 2);
}

#[test]
fn a_committed_transaction_stays() {
    let mut db = db("CREATE TABLE accounts (id INT, balance INT)");
    db.execute("BEGIN; INSERT INTO accounts VALUES (1, 1000)").unwrap();
    db.execute("INSERT INTO accounts VALUES (2, 2000); COMMIT").unwrap();
    assert_eq!(db.execute("SELECT * FROM accounts").unwrap().rows.len(), 2);
    assert!(db.execute("ROLLBACK").is_err());
}

#[test]
fn a_rollback_takes_back_the_new_rows_only() {
    let mut db = db("CREATE TABLE log (event TEXT); INSERT INTO log VALUES ('baseline')");
    db.execute("BEGIN; INSERT INTO log VALUES ('a'); INSERT INTO log VALUES ('b')").unwrap();
    assert_eq!(db.execute("SELECT * FROM log").unwrap().rows.len(), 3);
    db.execute("ROLLBACK").unwrap();
    assert_eq!(db.execute("SELECT * FROM log").unwrap().rows, [[text("baseline")]]);
}

/// The old version forgot the index here and turned NULL into the text 'NULL'.
#[test]
fn after_a_rollback_the_index_and_null_are_as_before() {
    let mut db = db("CREATE TABLE t (id INT, name TEXT); INSERT INTO t VALUES (1, NULL); CREATE INDEX ON t (id)");
    db.execute("BEGIN; INSERT INTO t VALUES (7, 'ann'); ROLLBACK").unwrap();
    db.execute("INSERT INTO t VALUES (7, 'ben')").unwrap();
    let answer = db.execute("SELECT name FROM t WHERE id = 7").unwrap();
    assert_eq!((answer.rows, answer.read), (vec![vec![text("ben")]], 1));
    assert_eq!(db.execute("SELECT id FROM t WHERE name IS NULL").unwrap().rows, [[int(1)]]);
}

#[test]
fn an_error_in_a_transaction_takes_everything_back() {
    let mut db = db("CREATE TABLE t (n INT)");
    let error = db.execute(
        "BEGIN; INSERT INTO t VALUES (1); CREATE TABLE extra (n INT); CREATE INDEX ON t (n);
         INSERT INTO t VALUES ('two'); COMMIT",
    );
    assert_eq!(error, Err(SqlError::Refused("'two' is not a number".into())));
    assert!(!db.in_transaction());
    assert_eq!(db.tables.len(), 1);
    assert!(db.tables["t"].rows.is_empty() && db.tables["t"].indexes.is_empty());
}

#[test]
fn without_begin_the_first_change_stays() {
    let mut db = db("CREATE TABLE t (n INT)");
    assert!(db.execute("INSERT INTO t VALUES (1); INSERT INTO t VALUES ('two')").is_err());
    assert_eq!(db.execute("SELECT * FROM t").unwrap().rows.len(), 1);
}
