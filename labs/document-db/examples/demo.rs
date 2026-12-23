//! The same documents and the same questions for all four versions, and how many
//! documents each of them has to read.
//! Run with: cargo run --release --example demo

use std::io;

use document_db::{open, Document, Store};
use serde_json::{json, Value};

const USERS: usize = 1000;

fn object(value: Value) -> Document {
    value.as_object().unwrap().clone()
}

fn ask(store: &dyn Store, filter: Value) -> io::Result<()> {
    let found = store.find("users", &object(filter.clone()))?;
    let index = found.index.map_or("no index".into(), |field| format!("index on {field}"));
    println!("  {filter:<48} {:>4} found, {:>4} read, {index}", found.documents.len(), found.read);
    Ok(())
}

fn main() -> io::Result<()> {
    let dir = std::env::temp_dir().join(format!("docdb-demo-{}", std::process::id()));
    println!("{USERS} users. Half of them are active, 50 live in each of 20 cities.");
    for version in 0..=3 {
        let folder = dir.join(format!("v{version}"));
        let mut store = open(version, &folder)?;
        for field in ["active", "email"] {
            store.create_index("users", field)?;
        }
        for i in 0..USERS {
            let user = json!({
                "email": format!("user{i}@example.com"),
                "city": format!("city {}", i % 20),
                "active": i % 2 == 0,
            });
            store.insert("users", object(user))?;
        }
        println!("\nv{version}");
        ask(&*store, json!({"email": "user42@example.com"}))?;
        ask(&*store, json!({"active": true, "email": "user42@example.com"}))?;
        ask(&*store, json!({"active": true}))?;
        ask(&*store, json!({"city": "city 2"}))?;

        // Another shape in the same collection.
        store.insert("users", object(json!({"email": "ana@example.com", "tags": ["new", 7]})))?;
        store.replace("users", 43, object(json!({"email": "moved@example.com"})))?;
        drop(store);
        let store = open(version, &folder)?;
        println!("  after a restart:");
        ask(&*store, json!({"email": "ana@example.com"}))?;
        ask(&*store, json!({"email": "user42@example.com"}))?;
        ask(&*store, json!({"email": "moved@example.com"}))?;
    }
    std::fs::remove_dir_all(&dir)
}
