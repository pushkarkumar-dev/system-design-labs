//! What the tests share.
#![allow(dead_code)] // not every test file needs everything

use std::collections::BTreeMap;
use std::io;

use btree_kv::disk::Sim;
use btree_kv::page::{Key, Value};
use btree_kv::tree::Tree;
use btree_kv::{v0, v1, v2, v3};

pub type Records = BTreeMap<Key, Value>;
pub type Open = fn(&Sim, usize) -> io::Result<Box<dyn Tree>>;

pub fn open_v1(sim: &Sim, page_size: usize) -> io::Result<Box<dyn Tree>> {
    Ok(Box::new(v1::BTree::on(sim.file("tree"), page_size)?))
}
pub fn open_v2(sim: &Sim, page_size: usize) -> io::Result<Box<dyn Tree>> {
    Ok(Box::new(v2::BTree::on(sim.file("tree"), sim.file("log"), page_size)?))
}
pub fn open_v3(sim: &Sim, page_size: usize) -> io::Result<Box<dyn Tree>> {
    Ok(Box::new(v3::BTree::on(sim.file("tree"), sim.file("log"), page_size)?))
}

/// An empty tree of each version.
pub fn all(page_size: usize) -> Vec<(&'static str, Box<dyn Tree>)> {
    let new = |open: Open| open(&Sim::default(), page_size).unwrap();
    vec![
        ("v0", Box::new(v0::BTree::new(page_size))),
        ("v1", new(open_v1)),
        ("v2", new(open_v2)),
        ("v3", new(open_v3)),
    ]
}

pub fn text(bytes: &[u8]) -> &str {
    std::str::from_utf8(bytes).unwrap()
}

/// Not random at all: the same seed always gives the same numbers.
pub struct Random(pub u64);

impl Random {
    pub fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as usize
    }
}
