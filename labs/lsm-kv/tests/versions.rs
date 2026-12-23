//! What each version is good for, in numbers: the same input runs through all of
//! them, and the counters say how much work it was.

use lsm_kv::{open, Options, Store, Work};
use tempfile::{tempdir, TempDir};

/// The memtable is written out after 4 keys, and 4 files make a merge.
fn small() -> Options {
    Options { memtable_keys: 4, sync: false, ..Options::default() }
}

/// `count` different keys, in an order that is not sorted.
fn load(version: usize, count: usize) -> (TempDir, Box<dyn Store>) {
    let dir = tempdir().unwrap();
    let mut store = open(version, dir.path(), small()).unwrap();
    for i in 0..count {
        store.put(name(i * 7 % count).as_bytes(), b"here").unwrap();
    }
    (dir, store)
}

fn name(i: usize) -> String {
    format!("user:{i:03}")
}

/// The work of one or more gets.
fn work_of(store: &dyn Store, gets: impl Fn(&dyn Store)) -> Work {
    let before = store.work();
    gets(store);
    let after = store.work();
    Work {
        files_opened: after.files_opened - before.files_opened,
        records_read: after.records_read - before.records_read,
        records_written: after.records_written - before.records_written,
    }
}

#[test]
fn v0_reads_the_whole_log_and_v1_one_block_of_every_file() {
    let missing = |store: &dyn Store| assert_eq!(store.get(b"user:050x").unwrap(), None);

    let (_dir, v0) = load(0, 100);
    assert_eq!(work_of(&*v0, missing).records_read, 100);

    let (_dir, v1) = load(1, 100);
    assert_eq!(v1.files().len(), 25);
    assert_eq!(work_of(&*v1, missing).files_opened, 25);
}

#[test]
fn with_filters_a_get_hardly_ever_opens_a_file_for_nothing() {
    let missing = |store: &dyn Store| {
        for i in 0..100 {
            assert_eq!(store.get(format!("nobody:{i}").as_bytes()).unwrap(), None);
        }
    };
    let files_opened = |version| work_of(&*load(version, 60).1, missing).files_opened;
    assert_eq!(files_opened(1), 1500, "15 files for each of 100 keys");
    assert!(files_opened(2) < 15);
    assert!(files_opened(3) < 15);
}

#[test]
fn v2_writes_everything_again_and_again_and_v3_does_not() {
    // 256 keys fill 64 memtables.
    let written = |version| {
        let (_dir, store) = load(version, 256);
        (store.work().records_written, store.files().len())
    };
    assert_eq!(written(1), (256, 64), "once, and never again");
    // The merges of v2 find 4, 7, 10, … 64 memtables: 714 of them, 4 keys each.
    assert_eq!(written(2), (256 + 4 * 714, 1));
    // In v3 every record moves up three sizes: to 4, 16 and 64 memtables.
    assert_eq!(written(3), (256 + 3 * 256, 1));
}

#[test]
fn a_tombstone_answers_from_the_newest_file() {
    for version in 1..=3 {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for i in 0..4 {
            store.put(name(i).as_bytes(), b"here").unwrap();
        }
        for i in 0..4 {
            store.delete(name(i).as_bytes()).unwrap();
        }
        assert_eq!(store.files(), ["2-2.sst", "1-1.sst"], "a delete makes a file, too");
        let work = work_of(&*store, |store| assert_eq!(store.get(name(0).as_bytes()).unwrap(), None));
        assert_eq!(work.files_opened, 1, "v{version}: the old value is never looked at");
    }
}

#[test]
fn a_merge_drops_tombstones_only_when_nothing_older_is_left() {
    // Round 1 to 4 write the keys, and round 5 deletes them.
    let after_deletes = |version, more_rounds| {
        let dir = tempdir().unwrap();
        let mut store = open(version, dir.path(), small()).unwrap();
        for _ in 0..4 {
            for i in 0..4 {
                store.put(name(i).as_bytes(), b"here").unwrap();
            }
        }
        for i in 0..4 {
            store.delete(name(i).as_bytes()).unwrap();
        }
        for i in 0..4 * more_rounds {
            store.put(format!("other:{i}").as_bytes(), b"here").unwrap();
        }
        for i in 0..4 {
            assert_eq!(store.get(name(i).as_bytes()).unwrap(), None, "v{version}: a deleted key came back");
        }
        (store.files(), store.work().records_written)
    };

    // v2 merges all files, so the tombstones and what they hide are gone:
    // 16 records from rounds 1 to 4, 4 merged, 4 tombstones, 8 others, 8 merged.
    assert_eq!(after_deletes(2, 2), (vec!["1-7.sst".into()], 16 + 4 + 4 + 8 + 8));
    // v3 leaves the old file alone, so the 4 tombstones go into the new one.
    assert_eq!(
        after_deletes(3, 3),
        (vec!["5-8.sst".into(), "1-4.sst".into()], 16 + 4 + 4 + 12 + 16)
    );
}

#[test]
fn a_store_in_which_everything_was_deleted_looks_nowhere() {
    let dir = tempdir().unwrap();
    let mut store = open(2, dir.path(), Options { merge_at: 2, ..small() }).unwrap();
    for i in 0..4 {
        store.put(name(i).as_bytes(), b"here").unwrap();
    }
    for i in 0..4 {
        store.delete(name(i).as_bytes()).unwrap();
    }
    assert_eq!(store.files(), ["1-2.sst"]);
    let work = work_of(&*store, |store| assert_eq!(store.get(name(0).as_bytes()).unwrap(), None));
    assert_eq!(work, Work::default());
}
