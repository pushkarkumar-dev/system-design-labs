//! # Is this tree whole?
//!
//! Reads all pages and looks for what a power cut or a mistake in the code can
//! leave behind. v3 finds its free pages with it, and the tests use it after
//! every step.

use std::collections::BTreeSet;
use std::io;

use crate::page::{damaged, Key, PageId, Value, ROOT};
use crate::tree::Tree;

#[derive(Default)]
pub struct Whole {
    /// The number of levels. A search reads one page on each.
    pub height: usize,
    /// Every page that the tree uses.
    pub pages: BTreeSet<PageId>,
    /// Every record, in order.
    pub records: Vec<(Key, Value)>,
    /// The leaves from left to right, and the one that each says comes next.
    leaves: Vec<(PageId, PageId)>,
}

pub fn check(tree: &dyn Tree) -> io::Result<Whole> {
    let mut whole = Whole::default();
    whole.visit(tree, ROOT, 1, (None, None))?;
    let after = whole.leaves.iter().skip(1).map(|leaf| leaf.0).chain([ROOT]);
    for ((id, next), expected) in whole.leaves.iter().zip(after) {
        if *next != expected {
            return Err(damaged(format!("leaf {id} says that page {next} comes next, not {expected}")));
        }
    }
    Ok(whole)
}

impl Whole {
    /// The keys of this page have to be between `from` and `to`.
    fn visit(
        &mut self,
        tree: &dyn Tree,
        id: PageId,
        level: usize,
        (from, to): (Option<&Key>, Option<&Key>),
    ) -> io::Result<()> {
        if !self.pages.insert(id) {
            return Err(damaged(format!("two ways lead to page {id}")));
        }
        let page = tree.read(id)?;
        let in_order = page.keys.windows(2).all(|two| two[0] < two[1]);
        let in_place = page.keys.iter().all(|key| from.is_none_or(|f| key >= f) && to.is_none_or(|t| key < t));
        if !in_order || !in_place {
            return Err(damaged(format!("page {id} has a key in the wrong place")));
        }
        if page.is_leaf() {
            if self.height > 0 && self.height != level {
                return Err(damaged(format!("leaf {id} is not on the level of the others")));
            }
            self.height = level;
            self.leaves.push((id, page.next));
            self.records.extend(page.records().map(|(k, v)| (k.clone(), v.clone())));
        }
        for (i, child) in page.children.iter().enumerate() {
            let from = if i == 0 { from } else { Some(&page.keys[i - 1]) };
            let to = page.keys.get(i).or(to);
            self.visit(tree, *child, level + 1, (from, to))?;
        }
        Ok(())
    }
}
