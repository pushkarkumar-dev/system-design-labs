//! What every version promises, checked on the four of them with the same input:
//! a get finds the newest value, also after a restart and after a crash.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use lsm_kv::{open, Options, Store};
use tempfile::{tempdir, TempDir};

/// Small numbers, so that a few writes are enough for files and merges. Nothing
/// waits for the disk: the crashes here are made by hand.
fn small() -> Options {
    Options { memtable_keys: 4, sync: false, ..Options::default() }
}

/// Four keys fill a memtable, so this makes one new file.
fn fill(store: &mut dyn Store, round: usize) {
    for key in ["ana", "ben", "cem", "dia"] {
        store.put(key.as_bytes(), format!("{key} {round}").as_bytes()).unwrap();
    }
}

fn text(store: &dyn Store, key: &str) -> Option<String> {
    store.get(key.as_bytes()).unwrap().map(|v| String::from_utf8(v).unwrap())
}

/// A copy of the folder: what is on the disk if the program dies right now.
fn copy(dir: &Path) -> TempDir {
    let other = tempdir().unwrap();
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        fs::copy(&path, other.path().join(path.file_name().unwrap())).unwrap();
    }
    other
}

/// Numbers that look random and are the same in every run.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % sides
    }
}

#[test]
fn every_version_gives_the_same_answers_as_a_plain_map() {
    for version in 0..=3 {
        for seed in 1..=3 {
            let dir = tempdir().unwrap();
            let mut dice = Dice(seed);
            let mut map = BTreeMap::new();
            let mut store = open(version, dir.path(), small()).unwrap();
            for step in 0..200 {
                let key = format!("key {}", dice.roll(15)).into_bytes();
                match dice.roll(20) {
                    0..=11 => {
                        let value = format!("value {step}").into_bytes();
                        store.put(&key, &value).unwrap();
                        map.insert(key, value);
                    }
                    12..=18 => {
                        store.delete(&key).unwrap();
                        map.remove(&key);
                    }
                    _ => {
                        drop(store);
                        store = open(version, dir.path(), small()).unwrap();
                    }
                }
                for i in 0..15 {
                    let key = format!("key {i}").into_bytes();
                    let expected = map.get(&key).cloned();
                    assert_eq!(store.get(&key).unwrap(), expected, "v{version}, seed {seed}, step {step}, key {i}");
                }
            }
        }
    }
}

#[test]
fn a_killed_program_loses_nothing_that_was_answered() {
    for version in 0..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for i in 0..18 {
            store.put(format!("key {i}").as_bytes(), b"here").unwrap();
            let crashed = copy(dir.path());
            let after = open(version, crashed.path(), small()).unwrap();
            for k in 0..=i {
                assert_eq!(text(&*after, &format!("key {k}")).as_deref(), Some("here"), "v{version}, key {k} of {i}");
            }
        }
    }
}

#[test]
fn a_crash_in_the_middle_of_a_flush_loses_nothing() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for key in ["ana", "ben", "cem"] {
            store.put(key.as_bytes(), b"here").unwrap();
        }
        let log = fs::read(dir.path().join("log")).unwrap();
        store.put(b"dia", b"here").unwrap(); // this one fills the memtable
        let file = fs::read(dir.path().join("1-1.sst")).unwrap();
        drop(store);

        // 1. Half of the file is written.
        let crashed = tempdir().unwrap();
        fs::write(crashed.path().join("log"), &log).unwrap();
        fs::write(crashed.path().join("1-1.new"), &file[..file.len() / 2]).unwrap();
        let mut store = open(version, crashed.path(), small()).unwrap();
        assert_eq!(text(&*store, "ana").as_deref(), Some("here"));
        assert!(store.files().is_empty());
        store.put(b"dia", b"here").unwrap();
        assert_eq!(store.files(), ["1-1.sst"]);

        // 2. The file is there, and the log is not empty yet.
        fs::write(dir.path().join("log"), &log).unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for key in ["ana", "ben", "cem", "dia"] {
            assert_eq!(text(&*store, key).as_deref(), Some("here"), "v{version} {key}");
        }
        store.put(b"eva", b"here").unwrap();
        assert_eq!(store.files(), ["2-2.sst", "1-1.sst"]);
    }
}

#[test]
fn a_crash_in_the_middle_of_a_merge_changes_no_answer() {
    for version in 2..=3 {
        // One merge is behind us, and the next one is one file away.
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        let before = if version == 2 { 6 } else { 7 };
        for round in 1..=before {
            fill(&mut *store, round);
        }
        for key in ["ana", "eva", "fay"] {
            store.delete(key.as_bytes()).unwrap();
        }
        let olds = store.files();
        let old_bytes: Vec<_> = olds.iter().map(|name| fs::read(dir.path().join(name)).unwrap()).collect();
        store.put(b"ben", b"new").unwrap(); // the memtable is full, and now there are enough files
        let after = store.files();
        assert!(after.len() < olds.len(), "v{version}: {after:?}");
        let answers = |store: &dyn Store| ["ana", "ben", "cem", "dia", "eva"].map(|key| text(store, key));
        let expected = answers(&*store);
        assert_eq!(expected, [None, Some("new".into()), Some(format!("cem {before}")), Some(format!("dia {before}")), None]);
        drop(store);

        // The merged file is there, and any of the old ones may still be there.
        for left in 0..1 << olds.len() {
            let crashed = copy(dir.path());
            for (i, name) in olds.iter().enumerate() {
                if left & (1 << i) != 0 {
                    fs::write(crashed.path().join(name), &old_bytes[i]).unwrap();
                }
            }
            let store = open(version, crashed.path(), small()).unwrap();
            assert_eq!(answers(&*store), expected, "v{version}, old files left: {left:b}");
            assert_eq!(store.files(), after, "v{version}, old files left: {left:b}");
        }
    }
}

#[test]
fn a_flush_that_fails_loses_nothing() {
    for (version, restart) in (1..=3).flat_map(|version| [(version, false), (version, true)]) {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        // A folder has the name that the new file needs, so it cannot be written.
        fs::create_dir(dir.path().join("1-1.new")).unwrap();
        for key in ["ana", "ben", "cem"] {
            store.put(key.as_bytes(), b"here").unwrap();
        }
        assert!(store.put(b"dia", b"here").is_err());
        assert!(store.files().is_empty());
        assert_eq!(text(&*store, "ana").as_deref(), Some("here"));

        fs::remove_dir(dir.path().join("1-1.new")).unwrap();
        if restart {
            // Now only the log has them. It is emptied when the file is complete.
            drop(store);
            store = open(version, dir.path(), small()).unwrap();
        }
        store.put(b"eva", b"here").unwrap();
        assert_eq!(store.files(), ["1-1.sst"]);
        for key in ["ana", "ben", "cem", "dia", "eva"] {
            assert_eq!(text(&*store, key).as_deref(), Some("here"));
        }
    }
}

#[test]
fn a_restart_goes_on_with_the_same_files() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for round in 1..=5 {
            fill(&mut *store, round);
        }
        store.put(b"eva", b"in the log").unwrap();
        let files = store.files();
        drop(store);
        let store = open(version, dir.path(), small()).unwrap();
        assert_eq!(store.files(), files);
        assert_eq!(text(&*store, "eva").as_deref(), Some("in the log"));
        assert_eq!(text(&*store, "dia").as_deref(), Some("dia 5"));
    }
}
