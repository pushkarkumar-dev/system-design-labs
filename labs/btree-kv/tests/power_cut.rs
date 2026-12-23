//! The power fails after every single step of a program: after each write, each
//! sync, each change of a file's length. What was written and not synced can be on
//! the disk, or not, or partly. Then the tree is opened again.

mod common;

use std::io;

use btree_kv::check::check;
use btree_kv::disk::{Disk, Sim, Step};
use btree_kv::tree::Tree;
use btree_kv::{v1, v2, v3};
use common::{open_v1, open_v2, open_v3, text, Open, Random, Records};

const PAGE: usize = 64;

/// The disks that a power cut after the first `done` steps can leave behind: each
/// step at risk arrived or not, in every combination.
fn there_or_not(sim: &Sim, done: usize) -> Vec<Sim> {
    let at_risk = sim.at_risk(done);
    let there = |mask: u32, i: usize| mask >> at_risk.iter().position(|&r| r == i).unwrap() & 1 == 1;
    let disk = |mask| sim.power_cut(done, |i| if there(mask, i) { usize::MAX } else { 0 });
    (0..1u32 << at_risk.len()).map(disk).collect()
}

/// And those where one write is cut off, while the others arrived or not.
fn cut_off(sim: &Sim, done: usize) -> Vec<Sim> {
    let mut disks = Vec::new();
    for torn in sim.at_risk(done) {
        let Step::Write { bytes, .. } = &sim.steps()[torn] else { continue };
        for cut in (1..bytes.len()).step_by(9) {
            for others in [0, usize::MAX] {
                disks.push(sim.power_cut(done, |i| if i == torn { cut } else { others }));
            }
        }
    }
    disks
}

/// What is in the tree when it is opened again.
fn after_restart(disk: &Sim, open: Open) -> io::Result<Records> {
    Ok(check(&*open(disk, PAGE)?)?.records.into_iter().collect())
}

/// Inserts, overwrites and deletes on small pages, with splits and joins on two
/// levels. Whenever the power fails, every one of them is there completely or not
/// at all, and when it had returned, it is there.
fn survives_every_power_cut(open: Open) {
    let sim = Sim::default();
    let mut tree = open(&sim, PAGE).unwrap();
    let (mut random, mut records) = (Random(5), Records::new());
    let (mut disks, mut heights) = (0, Vec::new());
    for i in 0..90 {
        let before = records.clone();
        let key = format!("{:02}", random.below(40)).into_bytes();
        if i == 0 {
            // The first round is the new and empty tree itself.
        } else if random.below(10) < if i < 45 { 9 } else { 2 } {
            let value = vec![b'a' + (i % 26) as u8; random.below(8)];
            tree.insert(&key, &value).unwrap();
            records.insert(key, value);
        } else {
            tree.delete(&key).unwrap();
            records.remove(&key);
        }

        let all = sim.steps().len();
        for done in 0..=all {
            let fine = |disk: &Sim| {
                let found = after_restart(disk, open).unwrap_or_else(|e| panic!("round {i}, step {done}: {e}"));
                assert!(found == records || done < all && found == before, "round {i}, step {done}: {found:?}");
            };
            for disk in there_or_not(&sim, done).iter().chain(&cut_off(&sim, done)) {
                fine(disk);
                disks += 1;
            }

            // Opening the tree writes something too, and the power fails there. It
            // is the second power cut, or the program was only killed before.
            for computer in [sim.power_cut(done, |_| usize::MAX), sim.kill(done)] {
                let old_steps = computer.steps().len();
                fine(&computer);
                for again in old_steps + 1..=computer.steps().len() {
                    there_or_not(&computer, again).iter().for_each(fine);
                    disks += 1 << computer.at_risk(again).len();
                }
            }
        }
        heights.push(check(&*tree).unwrap().height);
        sim.settle();
    }
    println!("{disks} disks");
    assert!(heights.contains(&3), "the test has to reach three levels");
}

#[test]
fn v2_survives_every_power_cut() {
    survives_every_power_cut(open_v2);
}

#[test]
fn v3_survives_every_power_cut() {
    survives_every_power_cut(open_v3);
}

/// The problem that v2 solves. Not only the new record is at risk: old ones go.
#[test]
fn v1_loses_old_records_when_the_power_fails_in_a_split() {
    let old = ["10", "20", "30", "40", "50", "60", "70", "80"];
    let sim = Sim::default();
    let mut tree = open_v1(&sim, PAGE).unwrap();
    old.iter().for_each(|key| tree.insert(key.as_bytes(), b"old").unwrap());
    sim.settle();
    tree.insert(b"90", b"new").unwrap();

    let page = |step| match step {
        Step::Write { at, .. } => Some(at / PAGE as u64),
        _ => None,
    };
    let written: Vec<u64> = sim.steps().into_iter().filter_map(page).collect();
    assert_eq!(written, [2, 3, 0], "the left half, the right half, the root");

    // The old records that a search finds, and how many of them a range finds.
    let left = |disk: Sim| {
        let tree = open_v1(&disk, PAGE).unwrap();
        let found = |key: &&str| matches!(tree.get(key.as_bytes()), Ok(Some(_)));
        let range = tree.range(b"10", b"80").map(|records| records.len());
        (old.into_iter().filter(found).collect::<Vec<_>>(), range.map_err(|e| e.to_string()))
    };
    let after = |writes| sim.power_cut(writes, |_| usize::MAX);
    assert_eq!(left(after(0)), (old.to_vec(), Ok(8)), "nothing is written yet");
    let missing = Err("page 3 is not in the file".to_string());
    assert_eq!(left(after(1)), (old[..6].to_vec(), missing), "70 and 80 are nowhere any more");
    assert_eq!(left(after(2)), (old[..6].to_vec(), Ok(8)), "no page shows the way to them");
    assert_eq!(left(after(3)), (old.to_vec(), Ok(8)), "all three pages");

    // The first page is only half written: the records in it cannot be read.
    let damaged = Err("page 2 is damaged".to_string());
    assert_eq!(left(sim.power_cut(1, |_| 30)), (old[..3].to_vec(), damaged));
}

/// A disk that gives up after some writes: it is full, or it breaks.
struct Failing {
    disk: Box<dyn Disk>,
    left: std::sync::Arc<std::sync::Mutex<usize>>,
}

impl Failing {
    fn use_one(&self) -> io::Result<()> {
        let mut left = self.left.lock().unwrap();
        *left = left.checked_sub(1).ok_or_else(|| io::Error::other("no space left"))?;
        Ok(())
    }
}

impl Disk for Failing {
    fn size(&self) -> io::Result<u64> {
        self.disk.size()
    }
    fn read_at(&self, at: u64, bytes: &mut [u8]) -> io::Result<()> {
        self.disk.read_at(at, bytes)
    }
    fn write_at(&mut self, at: u64, bytes: &[u8]) -> io::Result<()> {
        self.use_one().inspect_err(|_| {
            let _ = self.disk.write_at(at, &bytes[..bytes.len() / 2]); // the first half still fits
        })?;
        self.disk.write_at(at, bytes)
    }
    fn set_size(&mut self, size: u64) -> io::Result<()> {
        self.use_one()?;
        self.disk.set_size(size)
    }
    fn sync(&mut self) -> io::Result<()> {
        self.use_one()?;
        self.disk.sync()
    }
}

/// After an error nobody knows what is in the file. So the tree gives no answers
/// until it is opened again, and then it is whole.
#[test]
fn after_a_write_error_the_tree_stops_until_it_is_opened_again() {
    for steps in 5..90 {
        for version in [1, 2, 3] {
            let sim = Sim::default();
            let left = std::sync::Arc::new(std::sync::Mutex::new(steps));
            let file = |name| Box::new(Failing { disk: sim.file(name), left: left.clone() });
            let mut tree: Box<dyn Tree> = match version {
                1 => Box::new(v1::BTree::on(file("tree"), PAGE).unwrap()),
                2 => Box::new(v2::BTree::on(file("tree"), file("log"), PAGE).unwrap()),
                _ => Box::new(v3::BTree::on(file("tree"), file("log"), PAGE).unwrap()),
            };
            let mut promised = Vec::new();
            let error = loop {
                let key = format!("{:02}", promised.len());
                match tree.insert(key.as_bytes(), b"v") {
                    Ok(()) => promised.push(key),
                    Err(e) => break e,
                }
            };
            assert_eq!(error.to_string(), "no space left");

            *left.lock().unwrap() = usize::MAX; // there is room again
            let refused = "an earlier write failed: open the tree again, that reads what is really there";
            assert_eq!(tree.insert(b"x", b"").unwrap_err().to_string(), refused);
            assert_eq!(tree.get(b"00").unwrap_err().to_string(), refused);
            assert_eq!(tree.delete(b"00").unwrap_err().to_string(), refused);
            assert_eq!(tree.range(b"", b"z").unwrap_err().to_string(), refused);
            if version == 1 {
                continue; // v1 has nothing to repair it with
            }
            let records = after_restart(&sim, if version == 2 { open_v2 } else { open_v3 }).unwrap();
            let kept: Vec<&str> = records.keys().map(|key| text(key)).collect();
            assert!(kept == promised || kept[..kept.len() - 1] == promised, "v{version}, {steps} steps");
        }
    }
}
