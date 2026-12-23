//! What is different from version to version: how many documents a find reads.
//! These are the numbers for the page.

use document_db::{open, Document, Store};
use serde_json::{json, Value};
use tempfile::{tempdir, TempDir};

fn object(value: Value) -> Document {
    value.as_object().unwrap().clone()
}

/// 1,000 users. Everybody has an own email, 50 live in each of 20 cities, and
/// every second one is active.
fn users(version: usize, indexes: &[&str]) -> (TempDir, Box<dyn Store>) {
    let dir = tempdir().unwrap();
    let mut store = open(version, dir.path()).unwrap();
    for field in indexes {
        store.create_index("users", field).unwrap();
    }
    for i in 0..1000 {
        let user = json!({
            "email": format!("user{i}@example.com"),
            "city": format!("city {}", i % 20),
            "active": i % 2 == 0,
        });
        store.insert("users", object(user)).unwrap();
    }
    (dir, store)
}

/// How many documents were found, how many were read for it, and which index helped.
fn find(store: &dyn Store, filter: Value) -> (usize, usize, Option<String>) {
    let found = store.find("users", &object(filter)).unwrap();
    (found.documents.len(), found.read, found.index)
}

#[test]
fn without_an_index_a_find_reads_everything() {
    for version in 0..=3 {
        let (_dir, store) = users(version, &[]);
        assert_eq!(find(&*store, json!({"email": "user42@example.com"})), (1, 1000, None), "v{version}");
        assert_eq!(find(&*store, json!({"email": "nobody@example.com"})), (0, 1000, None), "v{version}");
    }
}

#[test]
fn v2_reads_only_what_is_on_the_list() {
    let (_dir, store) = users(2, &["email", "city"]);
    assert_eq!(find(&*store, json!({"email": "user42@example.com"})), (1, 1, Some("email".into())));
    assert_eq!(find(&*store, json!({"email": "nobody@example.com"})), (0, 0, Some("email".into())));
    assert_eq!(find(&*store, json!({"city": "city 2"})), (50, 50, Some("city".into())));
    assert_eq!(find(&*store, json!({"active": true})), (500, 1000, None), "this field has no index");
}

#[test]
fn v2_can_take_the_wrong_index_and_v3_does_not() {
    let filter = json!({"active": true, "email": "user42@example.com"});
    let (_dir, store) = users(2, &["active", "email"]);
    assert_eq!(find(&*store, filter.clone()), (1, 500, Some("active".into())));
    let (_dir, store) = users(3, &["active", "email"]);
    assert_eq!(find(&*store, filter), (1, 1, Some("email".into())));
}

/// An index is no help when half of the documents are on the list.
#[test]
fn v3_still_reads_half_for_a_field_with_two_values() {
    let (_dir, store) = users(3, &["active"]);
    assert_eq!(find(&*store, json!({"active": true})), (500, 500, Some("active".into())));
}
