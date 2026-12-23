//! The page of this lab has a small copy of the cache, in JavaScript. Does it do
//! the same? `page_cases.txt` says which commands were typed into it, what it
//! answered and what its log says. Here the real cache gets the same.

use std::fs;
use std::path::Path;

use kv_cache::command::run;
use kv_cache::{resp, v0, v2, v3, Store};
use tempfile::tempdir;

#[test]
fn the_cache_on_the_page_does_what_this_one_does() {
    let text = include_str!("page_cases.txt");
    let cases: Vec<&str> = text.split("\n\n").filter(|case| case.starts_with("case v")).collect();
    assert_eq!(cases.len(), 12);
    for case in cases {
        check(case.trim_end());
    }
}

fn check(case: &str) {
    let (title, rest) = case.split_once('\n').unwrap();
    let words: Vec<&str> = title.split(' ').collect();
    let (version, places): (&str, usize) = (words[1], words[3].parse().unwrap());
    let dir = tempdir().unwrap();
    let log = dir.path().join("cache.log");
    let start = |places: usize, now: u64| -> Box<dyn Store> {
        match version {
            "v0" => Box::new(v0::Cache::default()),
            "v2" => Box::new(v2::Cache::new(places)),
            _ => Box::new(v3::Cache::open(&log, places, now).unwrap()),
        }
    };
    let mut cache = start(places, 0);

    for line in rest.lines() {
        let (what, rest) = line.split_once(' ').unwrap_or((line, ""));
        match what {
            "run" => {
                let (command, expected) = rest.split_once(" > ").unwrap();
                let mut parts = command.split(' ');
                let now = parts.next().unwrap().parse().unwrap();
                let parts: Vec<Vec<u8>> = parts.map(|part| part.as_bytes().to_vec()).collect();
                let expected = match (parts[0].as_slice(), expected) {
                    (b"GET", "-") => resp::nothing(),
                    (b"GET", value) => resp::value(value.as_bytes()),
                    (b"SET", text) => resp::text(text),
                    (_, number) => resp::integer(number.parse().unwrap()),
                };
                assert_eq!(run(&parts, &mut *cache, now), expected, "{title}: {line}");
            }
            "open" => {
                let (now, places) = rest.split_once(' ').unwrap();
                drop(cache);
                cache = start(places.parse().unwrap(), now.parse().unwrap());
            }
            "log" => assert_eq!(written(&log), rest, "{title}: the log"),
            _ => panic!("unknown line {line}"),
        }
    }
}

/// The log, one command after the other.
fn written(path: &Path) -> String {
    let bytes = fs::read(path).unwrap();
    let mut lines = Vec::new();
    let mut done = 0;
    while let Some((command, len)) = resp::parse(&bytes[done..]).unwrap() {
        let words: Vec<_> = command.iter().map(|word| String::from_utf8_lossy(word)).collect();
        lines.push(words.join(" "));
        done += len;
    }
    lines.join(",")
}
