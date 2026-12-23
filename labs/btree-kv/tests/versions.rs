//! The same steps on all four versions. They have to give the same answers.

mod common;

use btree_kv::check::check;
use btree_kv::disk::Sim;
use btree_kv::page::{longest_record, Key};
use btree_kv::tree::Tree;
use btree_kv::{v1, v2, v3};
use common::{all, open_v2, open_v3, text, Random, Records};

/// `count` records: key:0000 = val:0000 and so on.
fn fill(tree: &mut dyn Tree, count: usize) {
    for i in 0..count {
        tree.insert(format!("key:{i:04}").as_bytes(), format!("val:{i:04}").as_bytes()).unwrap();
    }
}

#[test]
fn insert_get_overwrite_and_delete() {
    for (name, mut tree) in all(128) {
        assert_eq!(tree.get(b"hello").unwrap(), None, "{name}");
        tree.insert(b"hello", b"world").unwrap();
        tree.insert(b"foo", b"bar").unwrap();
        assert_eq!(tree.get(b"hello").unwrap().unwrap(), b"world", "{name}");
        assert_eq!(tree.get(b"missing").unwrap(), None, "{name}");

        tree.insert(b"hello", b"again").unwrap();
        assert_eq!(tree.get(b"hello").unwrap().unwrap(), b"again", "{name}");
        assert_eq!(check(&*tree).unwrap().records.len(), 2, "{name}: an overwrite is not a new record");

        assert!(tree.delete(b"hello").unwrap(), "{name}");
        assert!(!tree.delete(b"hello").unwrap(), "{name}: it is already gone");
        assert_eq!(tree.get(b"hello").unwrap(), None, "{name}");
        assert_eq!(tree.get(b"foo").unwrap().unwrap(), b"bar", "{name}");
    }
}

/// Before: v1 gave the first split page 0, the page of the root. The root then
/// pointed to itself, and the next search never came back.
#[test]
fn a_full_leaf_splits_and_everything_is_still_found() {
    for (name, mut tree) in all(128) {
        let mut last = 1;
        for i in 0..100 {
            tree.insert(format!("key:{i:04}").as_bytes(), b"value").unwrap();
            let height = check(&*tree).unwrap().height;
            assert!(height == last || height == last + 1, "{name}: a tree grows by one level at a time");
            last = height;
        }
        assert!(last >= 3, "{name}: the root was split twice, and it is still page 0");
        for i in 0..100 {
            assert!(tree.get(format!("key:{i:04}").as_bytes()).unwrap().is_some(), "{name}: key {i}");
        }
    }
}

#[test]
fn a_range_comes_back_in_order() {
    for (name, mut tree) in all(128) {
        fill(&mut *tree, 50);
        let found = tree.range(b"key:0010", b"key:0019").unwrap();
        let keys: Vec<&str> = found.iter().map(|(key, _)| text(key)).collect();
        let expected: Vec<String> = (10..20).map(|i| format!("key:{i:04}")).collect();
        assert_eq!(keys, expected, "{name}");
        assert_eq!(text(&found[9].1), "val:0019", "{name}");

        assert_eq!(tree.range(b"", b"zzz").unwrap().len(), 50, "{name}: over all leaves");
        assert_eq!(tree.range(b"key:0010x", b"key:0012x").unwrap().len(), 2, "{name}: the bounds need not exist");
        assert!(tree.range(b"x", b"z").unwrap().is_empty(), "{name}: behind the last key");
        assert!(tree.range(b"key:0019", b"key:0010").unwrap().is_empty(), "{name}: the wrong way round");
    }
}

/// Long and short records, an empty key, empty values. The tree grows and
/// shrinks, grows again and shrinks again.
#[test]
fn every_version_does_what_a_btreemap_does() {
    for page_size in [64, 200] {
        for (name, mut tree) in all(page_size) {
            let mut random = Random(page_size as u64);
            let mut expected = Records::new();
            let mut heights = Vec::new();
            for step in 0..1600 {
                let growing = step / 400 % 2 == 0;
                let key = key(random.below(150));
                if random.below(10) < if growing { 8 } else { 1 } {
                    let room = longest_record(page_size) - key.len();
                    let value = vec![b'a' + (step % 26) as u8; random.below(room + 1)];
                    tree.insert(&key, &value).unwrap();
                    expected.insert(key, value);
                } else {
                    assert_eq!(tree.delete(&key).unwrap(), expected.remove(&key).is_some());
                }
                if step % 4 == 0 {
                    let whole = check(&*tree).unwrap();
                    assert!(whole.records.iter().map(|(k, v)| (k, v)).eq(&expected), "{name}, step {step}");
                    heights.push(whole.height);
                }
                let (from, to) = (self::key(random.below(150)), self::key(random.below(150)));
                assert_eq!(tree.get(&from).unwrap(), expected.get(&from).cloned());
                let slice: Vec<_> = expected.iter().filter(|(k, _)| **k >= from && **k <= to).collect();
                let found = tree.range(&from, &to).unwrap();
                assert!(found.iter().map(|(k, v)| (k, v)).eq(slice), "{name}, step {step}");
            }
            assert!(heights.iter().max() >= Some(&3), "{name}: the test has to reach three levels");
        }
    }
}

/// The empty key, short ones and longer ones, up to 7 bytes.
fn key(i: usize) -> Key {
    if i == 0 {
        return Vec::new();
    }
    format!("{i}{}", "x".repeat(i % 5)).into_bytes()
}

/// Before: a longer key was cut off in the file, without an error. It was found
/// until the restart, and then it was gone.
#[test]
fn a_record_that_is_too_long_is_an_error_and_changes_nothing() {
    let most = longest_record(64);
    for (name, mut tree) in all(64) {
        tree.insert(b"a", b"old").unwrap();
        let error = tree.insert(b"a", &vec![b'x'; most]).unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::InvalidInput, "{name}");
        assert_eq!(error.to_string(), "a record can have 9 bytes here, and this one has 10");
        assert_eq!(tree.get(b"a").unwrap().unwrap(), b"old", "{name}");
        tree.insert(b"a", &vec![b'x'; most - 1]).unwrap();
        tree.insert(&vec![b'k'; most], b"").unwrap();
        assert_eq!(tree.get(&vec![b'k'; most]).unwrap().unwrap(), b"", "{name}");
    }
}

/// Real files, closed and opened again.
#[test]
fn the_files_are_still_there_after_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let open = |version: &str| -> Box<dyn Tree> {
        let path = dir.path().join(version).with_extension("db");
        match version {
            "v1" => Box::new(v1::BTree::open(&path, 128).unwrap()),
            "v2" => Box::new(v2::BTree::open(&path, 128).unwrap()),
            _ => Box::new(v3::BTree::open(&path, 128).unwrap()),
        }
    };
    for version in ["v1", "v2", "v3"] {
        let mut tree = open(version);
        fill(&mut *tree, 60);
        assert!(tree.delete(b"key:0007").unwrap());
        drop(tree);

        let mut tree = open(version);
        assert_eq!(check(&*tree).unwrap().records.len(), 59, "{version}");
        assert_eq!(tree.get(b"key:0007").unwrap(), None, "{version}");
        assert_eq!(text(&tree.get(b"key:0042").unwrap().unwrap()), "val:0042", "{version}");
        tree.insert(b"key:0007", b"back").unwrap();
        assert_eq!(check(&*tree).unwrap().records.len(), 60, "{version}");
    }
    // v2 and v3 empty the log when the pages are safe.
    assert_eq!(std::fs::metadata(dir.path().join("v2.wal")).unwrap().len(), 0);
}

#[test]
fn a_file_with_another_page_size_or_no_tree_is_an_error_and_stays_as_it_is() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("tree.db");
    fill(&mut v2::BTree::open(&path, 128).unwrap(), 60);
    let before = std::fs::read(&path).unwrap();
    for page_size in [64, 256, 1 << 16] {
        assert!(v1::BTree::open(&path, page_size).is_err());
        assert!(v2::BTree::open(&path, page_size).is_err());
        assert!(v3::BTree::open(&path, page_size).is_err());
    }
    assert!(std::fs::read(&path).unwrap() == before);

    std::fs::write(&path, "Dear diary").unwrap();
    assert!(v3::BTree::open(&path, 128).is_err());
    assert_eq!(std::fs::read(&path).unwrap(), b"Dear diary");
}

/// The newest 20 records stay, all older ones go. That is a queue, or a log of
/// the last hour.
#[test]
fn v3_uses_its_pages_again_and_v2_does_not() {
    let mut counts = Vec::new();
    for open in [open_v2, open_v3] {
        let mut tree = open(&Sim::default(), 128).unwrap();
        fill(&mut *tree, 20);
        for i in 20..400 {
            tree.insert(format!("key:{i:04}").as_bytes(), b"val:0000").unwrap();
            assert!(tree.delete(format!("key:{:04}", i - 20).as_bytes()).unwrap());
        }
        let whole = check(&*tree).unwrap();
        assert_eq!(whole.records.len(), 20);
        counts.push((whole.pages.len(), tree.page_count()));
    }
    println!("pages (used by the tree, in the file): v2 {:?}, v3 {:?}", counts[0], counts[1]);
    assert!(counts[0].1 > 100, "v2 has to show the problem");
    assert!(counts[1].1 < 12, "v3 has to solve it");
}

/// Every page is in the tree or free, never both, never neither. Also after the
/// tree was opened again, when the free pages are found and not remembered.
#[test]
fn v3_knows_every_free_page() {
    let sim = Sim::default();
    let open = |sim: &Sim| v3::BTree::on(sim.file("tree"), sim.file("log"), 64).unwrap();
    let mut tree = open(&sim);
    let mut random = Random(7);
    for step in 0..800 {
        let key = key(random.below(150));
        if random.below(10) < if step / 200 % 2 == 0 { 8 } else { 2 } {
            tree.insert(&key, b"v").unwrap();
        } else {
            tree.delete(&key).unwrap();
        }
        let mut pages = check(&tree).unwrap().pages;
        let used = pages.len();
        pages.extend(tree.free_pages());
        assert_eq!(pages.len(), used + tree.free_pages().len(), "step {step}: a page is used and free");
        assert_eq!(pages.len(), tree.page_count() as usize, "step {step}: a page is lost");
        if step % 100 == 0 {
            let mut remembered = tree.free_pages().to_vec();
            tree = open(&sim);
            remembered.sort();
            let mut found = tree.free_pages().to_vec();
            found.sort();
            assert_eq!(found, remembered);
        }
    }
}

#[test]
fn v3_gets_lower_again() {
    let mut tree = open_v3(&Sim::default(), 64).unwrap();
    fill_short(&mut *tree, 200);
    let height = check(&*tree).unwrap().height;
    assert!(height >= 4);
    for i in 0..200 {
        assert!(tree.delete(format!("{i:03}").as_bytes()).unwrap());
    }
    let whole = check(&*tree).unwrap();
    assert_eq!((whole.height, whole.pages.len(), whole.records.len()), (1, 1, 0));
}

fn fill_short(tree: &mut dyn Tree, count: usize) {
    (0..count).for_each(|i| tree.insert(format!("{i:03}").as_bytes(), b"v").unwrap());
}
