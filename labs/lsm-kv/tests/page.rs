//! The page of this lab has a small copy of the store, in JavaScript. Does it do
//! the same? `page_cases.txt` says what came in there, which files it had at the
//! end, and what it answered. Here the real store gets the same.

use std::fs;
use std::path::Path;

use lsm_kv::log::Log;
use lsm_kv::{open, Options, Store, Value};
use tempfile::tempdir;

#[test]
fn the_store_on_the_page_does_what_this_one_does() {
    let text = include_str!("page_cases.txt");
    let cases: Vec<&str> = text.split("\n\n").filter(|case| case.starts_with("case v")).collect();
    assert_eq!(cases.len(), 16);
    for case in cases {
        check(case);
    }
}

fn check(case: &str) {
    let (title, rest) = case.split_once('\n').unwrap();
    let numbers: Vec<usize> = title.split(' ').filter_map(|word| word.trim_start_matches('v').parse().ok()).collect();
    let options = Options { memtable_keys: numbers[1], merge_at: numbers[2], bits_per_key: numbers[3], sync: false };
    let dir = tempdir().unwrap();
    let mut store = open(numbers[0], dir.path(), options).unwrap();

    for line in rest.lines() {
        let mut words = line.split(' ');
        match words.next().unwrap() {
            "came" => {
                for word in words {
                    let (key, value) = word.trim_start_matches('!').split_once('=').unwrap();
                    let value = match value {
                        "-" => Value::Tombstone,
                        _ => Value::Live(value.into()),
                    };
                    if word.starts_with('!') {
                        drop(store);
                        die_in_the_flush(dir.path(), key, &value);
                        store = open(numbers[0], dir.path(), options).unwrap();
                    } else {
                        store.write(key.as_bytes(), value).unwrap();
                    }
                }
            }
            "files" => {
                let files: Vec<String> = words.filter(|w| !w.is_empty()).map(|w| format!("{w}.sst")).collect();
                assert_eq!(store.files(), files, "{title}");
            }
            "ask" => {
                let expected: Vec<&str> = words.collect();
                assert_eq!(ask(&*store, expected[0]), expected[1..], "{title}: {}", expected[0]);
            }
            _ => panic!("{line}"),
        }
    }
}

/// What a kill in the middle of a flush leaves behind: the record is in the log,
/// and next to it lies half a file.
fn die_in_the_flush(dir: &Path, key: &str, value: &Value) {
    let (mut log, _) = Log::open(dir, false).unwrap();
    log.append(key.as_bytes(), value).unwrap();
    fs::write(dir.join("99-99.new"), "half a file").unwrap();
}

/// The answer, how many files were opened for it, and how many records were read.
fn ask(store: &dyn Store, key: &str) -> Vec<String> {
    let before = store.work();
    let value = store.get(key.as_bytes()).unwrap().map(|value| String::from_utf8(value).unwrap());
    let after = store.work();
    vec![
        value.unwrap_or("-".into()),
        (after.files_opened - before.files_opened).to_string(),
        (after.records_read - before.records_read).to_string(),
    ]
}
