//! The same table and the same queries in v0, v1 and v2, then a transaction.
//!
//! cargo run --example demo

use mini_sql_db::query::prepare;
use mini_sql_db::sql::{parse, Statement};
use mini_sql_db::v3::Database;
use mini_sql_db::{v0, v1, v2, SqlError};

fn main() -> Result<(), SqlError> {
    let mut db = Database::default();
    db.execute("CREATE TABLE products (id INT, city TEXT, price INT); CREATE INDEX ON products (id)")?;
    let cities = ["Oslo", "Rome", "Lima", "Cairo"];
    for id in 1..=10_000 {
        let city = cities[id % 4];
        db.execute(&format!("INSERT INTO products VALUES ({id}, '{city}', {})", id * 7919 % 10_000))?;
    }

    println!("rows read from a table of 10,000{:>32} {:>7} {:>7}", "v0", "v1", "v2");
    for sql in [
        "SELECT * FROM products LIMIT 5",
        "SELECT * FROM products WHERE city = 'Rome' LIMIT 5",
        "SELECT * FROM products ORDER BY price LIMIT 5",
        "SELECT * FROM products WHERE id = 4711",
    ] {
        let statements = parse(sql)?;
        let Statement::Select(select) = &statements[0] else { unreachable!() };
        let query = prepare(&db.tables, select)?;
        let read = [v0::run, v1::run, v2::run].map(|run| run(&query).read);
        println!("  {sql:52} {:>7} {:>7} {:>7}", read[0], read[1], read[2]);
    }

    println!("\nthe steps of one query in v1, from the top:");
    for step in db.execute("SELECT * FROM products WHERE city = 'Rome' LIMIT 5")?.steps {
        println!("  {:14} gave {} rows", step.name, step.rows);
    }

    println!("\nan order and its payment, and the payment has a mistake:");
    db.execute("CREATE TABLE orders (id INT); CREATE TABLE payments (order_id INT, amount INT)")?;
    let both = "INSERT INTO orders VALUES (1); INSERT INTO payments VALUES (1, 'ten')";
    println!("  without BEGIN: {}", db.execute(both).unwrap_err());
    println!("  orders in the table: {}", db.execute("SELECT * FROM orders")?.rows.len());
    println!("  with BEGIN: {}", db.execute(&format!("BEGIN; {both}; COMMIT")).unwrap_err());
    println!("  orders in the table: {}", db.execute("SELECT * FROM orders")?.rows.len());
    Ok(())
}
