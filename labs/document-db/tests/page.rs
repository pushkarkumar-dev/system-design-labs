//! The page at /document-db/ has its own small copy of this store, so it can run
//! in a browser. `page_cases.txt` is what that copy answered. The real code has
//! to answer the same.

use std::fs::{self, OpenOptions};

use document_db::{bytes, open, Document, Store};
use serde_json::{from_str, Value};
use tempfile::tempdir;

fn object(json: &str) -> Document {
    from_str::<Value>(json).unwrap().as_object().unwrap().clone()
}

#[test]
fn the_page_answers_like_the_code() {
    let cases = include_str!("page_cases.txt");
    let club: Vec<Document> = cases.lines().filter_map(|line| line.strip_prefix("doc ")).map(object).collect();
    assert_eq!(club.len(), 1000);

    let (mut checked, mut version) = (0, 0);
    let mut folder = tempdir().unwrap();
    let mut store: Option<Box<dyn Store>> = None;
    for (number, line) in cases.lines().enumerate() {
        let at = format!("line {}", number + 1);
        let (word, rest) = line.split_once(' ').unwrap_or((line, ""));
        match word {
            "bytes" => {
                let (hex, json) = rest.split_once(' ').unwrap();
                let real = bytes::encode(&object(json)).unwrap();
                assert_eq!(real.iter().map(|b| format!("{b:02x}")).collect::<String>(), hex, "{at}");
                checked += 1;
            }
            "version" => {
                version = rest.parse().unwrap();
                folder = tempdir().unwrap();
                let mut fresh = open(version, folder.path()).unwrap();
                for document in &club {
                    fresh.save("users", document.clone()).unwrap();
                }
                store = Some(fresh);
            }
            "index" => {
                store.as_mut().unwrap().create_index("users", rest).unwrap();
            }
            "save" => store.as_mut().unwrap().save("users", object(rest)).unwrap(),
            "restart" => {
                drop(store.take());
                store = Some(open(version, folder.path()).unwrap());
            }
            // Half a document: the whole one is saved, then the end of the file is cut away.
            "tear" => {
                let (cut, json) = rest.split_once(' ').unwrap();
                store.as_mut().unwrap().save("users", object(json)).unwrap();
                let path = folder.path().join("users.docs");
                let len = fs::metadata(&path).unwrap().len();
                let file = OpenOptions::new().write(true).open(&path).unwrap();
                file.set_len(len - cut.parse::<u64>().unwrap()).unwrap();
            }
            "size" => {
                let found = store.as_ref().unwrap().find("users", &Document::new()).unwrap();
                assert_eq!(found.documents.len(), rest.parse::<usize>().unwrap(), "{at}");
                checked += 1;
            }
            "find" => {
                let parts: Vec<&str> = rest.split(" | ").collect();
                let filter = object(parts[0]);
                let store = store.as_ref().unwrap();
                // A find by `_id` alone is a get: the store knows where it is.
                let (read, ids, index) = match filter.get("_id").and_then(Value::as_u64) {
                    Some(id) => match store.get("users", id).unwrap() {
                        Some(_) => (1, vec![id], None),
                        None => (0, vec![], None),
                    },
                    None => {
                        let found = store.find("users", &filter).unwrap();
                        let ids = found.documents.iter().map(|d| d["_id"].as_u64().unwrap()).collect();
                        (found.read, ids, found.index)
                    }
                };
                let real = format!("{read} | {} {} | {}", ids.len(), ids.iter().sum::<u64>(), index.as_deref().unwrap_or("-"));
                if filter.contains_key("_id") {
                    assert_eq!(real.rsplit_once(" | ").unwrap().0, format!("{} | {}", parts[1], parts[2]), "{at}: {line}");
                } else {
                    assert_eq!(real, format!("{} | {} | {}", parts[1], parts[2], parts[3]), "{at}: {line}");
                }
                checked += 1;
            }
            _ => {}
        }
    }
    assert!(checked > 100, "only {checked} cases");
}
