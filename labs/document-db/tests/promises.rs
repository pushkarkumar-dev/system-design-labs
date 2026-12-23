//! What every version promises, checked on the four of them with the same input.

use std::path::Path;

use document_db::{matches, open, Document, Filter, Store};
use serde_json::{json, Value};
use tempfile::tempdir;

fn object(value: Value) -> Document {
    value.as_object().unwrap().clone()
}

fn all(dir: &Path) -> Vec<Box<dyn Store>> {
    (0..=3).map(|version| open(version, &dir.join(version.to_string())).unwrap()).collect()
}

fn names(store: &dyn Store, filter: Value) -> Vec<String> {
    let found = store.find("users", &object(filter)).unwrap();
    found.documents.iter().map(|document| document["name"].as_str().unwrap().into()).collect()
}

/// Numbers that look random and are the same in every run.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    /// Each field is there or not, and has one of a few values that are easy to
    /// mix up.
    fn fields(&mut self) -> Document {
        let values = [
            json!("1"), json!(1), json!(1.0), json!(-0.0), json!(0.0), json!(true), json!("true"),
            json!(null), json!([1, -0.0]), json!([1, 0.0]), json!({"a": 1}),
        ];
        let mut fields = Document::new();
        for field in ["a", "b", "c"] {
            if self.roll(3) > 0 {
                fields.insert(field.into(), values[self.roll(values.len())].clone());
            }
        }
        fields
    }
}

#[test]
fn every_version_gives_the_same_answers_as_a_plain_list() {
    for seed in 1..=5 {
        let dir = tempdir().unwrap();
        let mut dice = Dice(seed);
        let mut list: Vec<Document> = Vec::new();
        let mut stores = all(dir.path());
        for step in 0..300 {
            match dice.roll(12) {
                0..=6 => {
                    let mut document = dice.fields();
                    for store in &mut stores {
                        assert_eq!(store.insert("things", document.clone()).unwrap(), list.len() as u64 + 1);
                    }
                    document.insert("_id".into(), (list.len() + 1).into());
                    list.push(document);
                }
                7..=9 if !list.is_empty() => {
                    let mut document = dice.fields();
                    let place = dice.roll(list.len());
                    for store in &mut stores {
                        assert!(store.replace("things", place as u64 + 1, document.clone()).unwrap());
                    }
                    document.insert("_id".into(), (place + 1).into());
                    list[place] = document;
                }
                10 => {
                    let field = ["a", "b", "c"][dice.roll(3)];
                    for store in &mut stores {
                        store.create_index("things", field).unwrap();
                    }
                }
                _ => {
                    for (version, store) in stores.iter_mut().enumerate().skip(1) {
                        *store = open(version, &dir.path().join(version.to_string())).unwrap();
                    }
                }
            }
            let filter: Filter = dice.fields();
            let expected: Vec<_> = list.iter().filter(|document| matches(document, &filter)).cloned().collect();
            for (version, store) in stores.iter().enumerate() {
                let found = store.find("things", &filter).unwrap();
                assert_eq!(found.documents, expected, "v{version}, seed {seed}, step {step}, {filter:?}");
                assert!(found.read <= list.len());
            }
        }
    }
}

#[test]
fn a_document_can_have_any_fields() {
    let dir = tempdir().unwrap();
    for mut store in all(dir.path()) {
        store.insert("users", object(json!({"name": "ana", "age": 30}))).unwrap();
        store.insert("users", object(json!({"name": "ben", "tags": ["new", 7], "home": {"city": "Rome"}}))).unwrap();
        store.insert("users", object(json!({"name": "cem", "age": null}))).unwrap();
        assert_eq!(names(&*store, json!({})), ["ana", "ben", "cem"]);
        assert_eq!(names(&*store, json!({"home": {"city": "Rome"}})), ["ben"]);
        assert_eq!(names(&*store, json!({"age": null})), ["cem"], "ben has no age at all");
        assert_eq!(store.get("users", 1).unwrap(), Some(object(json!({"_id": 1, "name": "ana", "age": 30}))));
        assert_eq!(store.get("users", 4).unwrap(), None);
        assert_eq!(store.get("nobody", 1).unwrap(), None);
    }
}

#[test]
fn a_replaced_document_is_found_by_its_new_values_only() {
    let dir = tempdir().unwrap();
    for mut store in all(dir.path()) {
        store.create_index("users", "city").unwrap();
        store.insert("users", object(json!({"name": "ana", "city": "Rome"}))).unwrap();
        store.insert("users", object(json!({"name": "ben", "city": "Rome"}))).unwrap();
        assert!(store.replace("users", 1, object(json!({"name": "ana", "city": "Oslo"}))).unwrap());
        assert_eq!(names(&*store, json!({"city": "Rome"})), ["ben"]);
        assert_eq!(names(&*store, json!({"city": "Oslo"})), ["ana"]);
        let rome = store.find("users", &object(json!({"city": "Rome"}))).unwrap();
        assert_eq!(rome.read, if rome.index.is_some() { 1 } else { 2 }, "ana is not on that list any more");
        assert!(!store.replace("users", 3, object(json!({"name": "cem"}))).unwrap(), "there is no 3");
        assert_eq!(names(&*store, json!({})), ["ana", "ben"]);
    }
}

#[test]
fn a_restart_keeps_the_documents_and_the_indexes() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path()).unwrap();
        store.create_index("users", "name").unwrap();
        store.insert("users", object(json!({"name": "ana"}))).unwrap();
        store.insert("users", object(json!({"name": "ben"}))).unwrap();
        drop(store);
        let mut store = open(version, dir.path()).unwrap();
        assert_eq!(store.insert("users", object(json!({"name": "cem"}))).unwrap(), 3);
        for name in ["ana", "ben", "cem"] {
            assert_eq!(names(&*store, json!({"name": name})), [name], "v{version}");
        }
        let found = store.find("users", &object(json!({"name": "cem"}))).unwrap();
        assert_eq!(found.read, if version == 1 { 3 } else { 1 }, "v{version}");
    }
}

/// The name becomes a file name.
#[test]
fn a_collection_name_can_not_leave_the_folder() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let inside = dir.path().join("db");
        let mut store = open(version, &inside).unwrap();
        for name in ["../stolen", "a/b", "..", "", "Users", "caf\u{e9}", "a\0", &"x".repeat(65)] {
            let error = store.insert(name, object(json!({"a": 1}))).unwrap_err();
            assert_eq!(error.kind(), std::io::ErrorKind::InvalidInput, "v{version}, {name:?}");
            assert!(store.find(name, &Filter::new()).unwrap().documents.is_empty());
            assert!(version == 1 || store.create_index(name, "a").is_err());
        }
        store.insert(&"x".repeat(64), object(json!({"a": 1}))).unwrap();
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1, "nothing beside the folder");
    }
}

/// A number that does not fit is refused, before anything is stored.
#[test]
fn a_refused_document_leaves_nothing_behind() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path()).unwrap();
        store.create_index("users", "name").unwrap();
        assert!(store.insert("users", object(json!({"name": "ana", "n": u64::MAX}))).is_err());
        assert_eq!(store.insert("users", object(json!({"name": "ben", "n": i64::MAX}))).unwrap(), 1);
        assert!(names(&*store, json!({"name": "ana"})).is_empty());
        assert_eq!(open(version, dir.path()).unwrap().next_id("users"), 2);
    }
}
