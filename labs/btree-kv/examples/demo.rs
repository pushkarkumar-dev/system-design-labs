//! Watch a tree grow, and count the pages that it reads and writes.
//!
//! Run with: cargo run --example demo
//! With a bigger tree: cargo run --release --example demo 100000

use std::io;

use btree_kv::check::check;
use btree_kv::disk::{Sim, Step};
use btree_kv::page::{PageId, ROOT};
use btree_kv::tree::Tree;
use btree_kv::{v1, v2, v3};

/// Every level of the tree on its own line.
fn show(tree: &dyn Tree) -> io::Result<()> {
    let mut level = vec![ROOT];
    while !level.is_empty() {
        let mut below = Vec::new();
        for id in &level {
            let page = tree.read(*id)?;
            let keys: Vec<_> = page.keys.iter().map(|key| String::from_utf8_lossy(key)).collect();
            print!("   page {id}: {:<14}", keys.join(" "));
            below.extend(&page.children);
        }
        println!();
        level = below;
    }
    Ok(())
}

fn written(sim: &Sim) -> Vec<PageId> {
    let page = |step| match step {
        Step::Write { at, .. } => Some((at / 64) as PageId),
        _ => None,
    };
    sim.steps().into_iter().filter_map(page).collect()
}

/// 1000000 becomes 1,000,000.
fn commas(n: usize) -> String {
    let digits = n.to_string();
    let groups = digits.as_bytes().rchunks(3).rev().map(|group| String::from_utf8_lossy(group));
    groups.collect::<Vec<_>>().join(",")
}

fn main() -> io::Result<()> {
    println!("Small pages: 64 bytes, room for five of these records.\n");
    let sim = Sim::default();
    let mut tree = v1::BTree::on(sim.file("tree"), 64)?;
    for key in ["10", "20", "30", "40", "50", "60", "70", "80"] {
        tree.insert(key.as_bytes(), b"old")?;
    }
    show(&tree)?;
    sim.settle();
    tree.insert(b"90", b"new")?;
    println!("\ninsert 90: its leaf is full and splits. Pages written: {:?}\n", written(&sim));
    show(&tree)?;

    sim.settle();
    tree.get(b"70")?;
    println!("\nget 70 reads {} pages, one on each level.", sim.reads());
    sim.settle();
    let found = tree.range(b"30", b"80")?.len();
    println!("range 30 to 80 finds {found} records and reads {} pages.\n", sim.reads());

    let count = std::env::args().nth(1).and_then(|n| n.parse().ok()).unwrap_or(10_000);
    println!("Pages of 4,096 bytes, and {} records:", commas(count));
    let sim = Sim::default();
    let mut tree = v1::BTree::on(sim.file("tree"), 4096)?;
    for i in 0..count {
        tree.insert(format!("user:{i:06}").as_bytes(), format!("name {i:06}").as_bytes())?;
        if i % 500 == 0 {
            sim.settle(); // forget the steps, they take a lot of memory
        }
    }
    let whole = check(&tree)?;
    let above = whole.pages.iter().filter(|id| tree.read(**id).is_ok_and(|page| !page.is_leaf())).count();
    println!("   {} levels, {} pages, {above} of them above the leaves", whole.height, commas(whole.pages.len()));
    sim.settle();
    tree.get(b"user:004711")?;
    println!("   one record: {} pages read", sim.reads());
    sim.settle();
    let found = tree.range(b"", b"z")?.len();
    println!("   all {} records in order: {} pages read\n", commas(found), commas(sim.reads()));

    println!("20 records stay. 1,000 times: insert a new one, delete the oldest.");
    let (two, three) = (Sim::default(), Sim::default());
    let mut trees: [(&str, Box<dyn Tree>); 2] = [
        ("v2", Box::new(v2::BTree::on(two.file("tree"), two.file("log"), 64)?)),
        ("v3", Box::new(v3::BTree::on(three.file("tree"), three.file("log"), 64)?)),
    ];
    for (name, tree) in &mut trees {
        for i in 0..1_020 {
            tree.insert(format!("{i:04}").as_bytes(), b"v")?;
            if i >= 20 {
                tree.delete(format!("{:04}", i - 20).as_bytes())?;
            }
        }
        println!("   {name}: {} pages in the file", tree.page_count());
    }
    Ok(())
}
