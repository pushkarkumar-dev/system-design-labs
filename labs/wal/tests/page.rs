//! The page of this lab runs a small copy of the log in the browser. These are the
//! files that copy leaves behind after many crashes (`page_cases.txt`, made by
//! `node tools/labs_check.mjs wal --write`). The real log has to find the same
//! records in them, or refuse the same files.

use std::fs;
use std::io;

use wal::{v1, v2, v3, LogRecord};

#[derive(Default)]
struct Case {
    name: String,
    version: u32,
    note: u64,
    files: Vec<(u64, Vec<u8>)>,
    back: Vec<(u64, String)>,
    refused: bool,
}

fn bytes(hex: &str) -> Vec<u8> {
    (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect()
}

fn cases() -> Vec<Case> {
    let mut all: Vec<Case> = Vec::new();
    for line in include_str!("page_cases.txt").lines().filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let (word, rest) = line.split_once(' ').unwrap_or((line, ""));
        if word == "case" {
            all.push(Case { name: rest.into(), ..Default::default() });
            continue;
        }
        let case = all.last_mut().unwrap();
        let (first, more) = rest.split_once(' ').unwrap_or((rest, ""));
        match word {
            "version" => case.version = rest.parse().unwrap(),
            "note" => case.note = rest.parse().unwrap(),
            "file" => case.files.push((first.parse().unwrap(), bytes(more))),
            "back" => case.back.push((first.parse().unwrap(), more.into())),
            "refused" => case.refused = true,
            other => panic!("unknown word {other}"),
        }
    }
    all
}

fn open(case: &Case) -> io::Result<Vec<LogRecord>> {
    let dir = tempfile::tempdir()?;
    if case.version == 3 {
        for (first, data) in &case.files {
            fs::write(dir.path().join(format!("{first:020}.log")), data)?;
        }
        if case.note > 0 {
            fs::write(dir.path().join("CHECKPOINT"), format!("{}\n", case.note))?;
        }
        return Ok(v3::Wal::open(dir.path(), 156)?.1);
    }
    let path = dir.path().join("log");
    fs::write(&path, &case.files[0].1)?;
    if case.version == 1 { Ok(v1::Wal::open(&path)?.1) } else { Ok(v2::Wal::open(&path)?.1) }
}

#[test]
fn the_page_and_the_real_log_find_the_same_records() {
    let all = cases();
    assert!(all.len() > 25, "only {} cases", all.len());
    for case in &all {
        match open(case) {
            Ok(records) => {
                assert!(!case.refused, "{}: the page refuses these files, the real log opens them", case.name);
                let real: Vec<_> = records.iter().map(|r| (r.offset, String::from_utf8(r.decode_data()).unwrap())).collect();
                assert_eq!(real, case.back, "{}", case.name);
            }
            Err(e) => assert!(case.refused, "{}: the real log refuses these files ({e}), the page opens them", case.name),
        }
    }
}
