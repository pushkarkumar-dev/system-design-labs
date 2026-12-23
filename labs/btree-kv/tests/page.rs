//! The page of this lab runs a copy of the tree in the browser. `page_cases.txt`
//! (made by `node tools/labs_check.mjs btree-kv --write`) is what that copy did:
//! inserts and deletes, with the checksum of all pages after each one, and the
//! files it left behind after many crashes. The real tree has to do the same.

mod common;

use std::collections::BTreeMap;
use std::io;

use btree_kv::disk::Sim;
use btree_kv::tree::Tree;
use btree_kv::v0;
use common::{open_v1, open_v2, open_v3, text};

/// Each case: its first line, and the lines below it.
fn cases(kind: &str) -> Vec<(Vec<&'static str>, Vec<&'static str>)> {
    let blocks = include_str!("page_cases.txt").split("\n\n").map(|block| block.lines());
    let split = blocks.filter_map(|mut lines| Some((lines.next()?.split(' ').collect::<Vec<_>>(), lines.collect())));
    let found: Vec<_> = split.filter(|(first, _): &(Vec<_>, _)| first[0] == kind).collect();
    assert!(found.len() >= 12, "only {} cases of {kind}", found.len());
    found
}

fn open(version: &str, sim: &Sim, page_size: &str) -> io::Result<Box<dyn Tree>> {
    let page_size = page_size.parse().unwrap();
    match version {
        "0" => Ok(Box::new(v0::BTree::new(page_size))),
        "1" => open_v1(sim, page_size),
        "2" => open_v2(sim, page_size),
        _ => open_v3(sim, page_size),
    }
}

/// All pages in a row, as they are in the file. v0 has none, so they are encoded here.
fn pages(sim: &Sim, tree: &dyn Tree) -> Vec<u8> {
    let file = sim.file("tree");
    let mut all = vec![0; file.size().unwrap() as usize];
    file.read_at(0, &mut all).unwrap();
    if all.is_empty() {
        all = (0..tree.page_count()).flat_map(|id| tree.read(id).unwrap().encode(tree.page_size())).collect();
    }
    all
}

#[test]
fn the_page_and_the_real_tree_write_the_same_bytes() {
    for (head, steps) in cases("work") {
        let sim = Sim::default();
        let mut tree = open(head[1], &sim, head[2]).unwrap();
        for (i, step) in steps.iter().enumerate() {
            let words: Vec<&str> = step[1..].split(' ').collect();
            match step.as_bytes()[0] {
                b'+' => tree.insert(words[0].as_bytes(), words[1].as_bytes()).unwrap(),
                _ => assert!(tree.delete(words[0].as_bytes()).unwrap(), "{head:?}, step {i}: {step}"),
            }
            let sum = format!("{:x}", crc32fast::hash(&pages(&sim, &*tree)));
            assert_eq!(sum, *words.last().unwrap(), "{head:?}, step {i}: {step}");
        }
    }
}

#[test]
fn the_page_and_the_real_tree_find_the_same_after_a_crash() {
    for (head, lines) in cases("crash") {
        let sim = Sim::default();
        let mut expected = Vec::new();
        for line in lines {
            match line.split_once(' ').unwrap() {
                (name @ ("file" | "log"), hex) => {
                    let bytes: Vec<u8> = hex.as_bytes().chunks(2).map(|two| u8::from_str_radix(text(two), 16).unwrap()).collect();
                    sim.file(if name == "file" { "tree" } else { "log" }).write_at(0, &bytes).unwrap();
                }
                _ => expected.push(line.trim_end().to_string()),
            }
        }
        assert_eq!(answers(open(head[1], &sim, head[2])), expected, "{head:?}");
    }
}

/// What a search finds in each room, and what the list of all rooms says.
fn answers(tree: io::Result<Box<dyn Tree>>) -> Vec<String> {
    let tree = match tree {
        Ok(tree) => tree,
        Err(e) => return vec![format!("refused {e}")],
    };
    let (mut finds, mut fails) = (String::from("finds"), BTreeMap::new());
    for room in 10..100 {
        match tree.get(room.to_string().as_bytes()) {
            Ok(Some(name)) => finds += &format!(" {room} {}", text(&name)),
            Ok(None) => {}
            Err(e) => *fails.entry(e.to_string()).or_insert_with(String::new) += &format!(" {room}"),
        }
    }
    let list = match tree.range(b"10", b"99") {
        Ok(all) => all.iter().fold(String::from("range"), |line, (k, v)| line + " " + text(k) + " " + text(v)),
        Err(e) => format!("stops {e}"),
    };
    let fails = fails.iter().map(|(what, rooms)| format!("{what}{rooms}"));
    std::iter::once(finds).chain(fails).chain([list]).collect()
}
