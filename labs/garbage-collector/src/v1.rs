//! # v1 — Generations
//!
//! Most new objects are garbage a moment later: the text of one answer, the
//! list for one page. An object that has been there for a while usually stays.
//! So v1 keeps two groups. A *small collection* looks at the young objects
//! only, and it runs often. An object that survived two of them counts as old
//! and is left alone. A *full collection* looks at everything, like v0, and it
//! runs rarely.
//!
//! Looking at the young objects only has a trap: sometimes the one arrow to a
//! young object comes from an old one, and nobody looks there. So every old
//! object that points to a young one is written down (`remembered`), and a
//! small collection starts at the roots *and* at these. An arrow from old to
//! young can come up in two ways:
//!
//! 1. The program draws it. `link` watches out for that: the *write barrier*.
//! 2. The arrow was there before, and the object it starts from gets old. No
//!    `link` runs then, so `survived` has to write it down.
//!
//! Here an object that gets old stays in its slot and only changes its label.
//! The JVM copies it to another part of the memory instead, and then has to
//! change every arrow that points to it.
//!
//! The problem that is left: old garbage waits for a full collection, and in
//! that one the program stands still as long as in v0. v2 cuts it into pieces.

use std::collections::BTreeSet;
use std::mem::take;

use crate::{remove_one, Handle, Memory, Slots};

/// An object that survived this many small collections is old.
pub const OLD_AGE: u8 = 2;

pub struct Object {
    pub name: String,
    pub refs: Vec<Handle>,
    marked: bool,
    age: u8,
    old: bool,
}

#[derive(Default)]
pub struct Heap {
    slots: Slots<Object>,
    roots: Vec<Handle>,
    /// All young objects. A small collection sweeps these and nothing else.
    young: Vec<Handle>,
    /// The old objects that may point to a young one.
    remembered: BTreeSet<Handle>,
    looks: usize,
    pauses: Vec<usize>,
}

impl Heap {
    pub fn new() -> Self {
        Self::default()
    }

    /// A small collection: the old objects are not looked at.
    pub fn collect_young(&mut self) {
        let mut todo = self.roots.clone();
        for &h in &self.remembered {
            todo.extend(&self.slots[h].refs);
            self.looks += 1;
        }
        self.mark(todo, true);

        for h in take(&mut self.young) {
            self.looks += 1;
            if self.slots[h].marked {
                self.survived(h);
            } else {
                self.slots.delete(h);
            }
        }
        self.forget();
        self.pauses.push(take(&mut self.looks));
    }

    /// A young object is still in use. After two times it is old.
    fn survived(&mut self, h: Handle) {
        let object = &mut self.slots[h];
        object.marked = false;
        object.age += 1;
        if object.age < OLD_AGE {
            self.young.push(h);
        } else {
            object.old = true;
            // Its arrows may lead to young objects.
            self.remembered.insert(h);
        }
    }

    /// Keep only the old objects that still point to a young one.
    fn forget(&mut self) {
        let slots = &self.slots;
        self.remembered.retain(|&h| slots[h].refs.iter().any(|&to| !slots[to].old));
    }

    /// A full collection: everything is looked at, as in v0.
    pub fn collect_all(&mut self) {
        self.mark(self.roots.clone(), false);

        for h in 0..self.slots.len() {
            self.looks += 1;
            let Some(object) = self.slots.get_mut(h) else {
                continue;
            };
            if object.marked {
                object.marked = false;
                object.old = true;
            } else {
                self.slots.delete(h);
            }
        }
        // All that is left counts as old now. Without young
        // objects there is no arrow to one either.
        self.young.clear();
        self.remembered.clear();
        self.pauses.push(take(&mut self.looks));
    }

    /// Follow the arrows. With `young_only` it stops at every old object.
    fn mark(&mut self, mut todo: Vec<Handle>, young_only: bool) {
        while let Some(h) = todo.pop() {
            let object = &mut self.slots[h];
            if object.marked || (young_only && object.old) {
                continue;
            }
            object.marked = true;
            todo.extend(&object.refs);
            self.looks += 1;
        }
    }

    pub fn is_old(&self, h: Handle) -> bool {
        self.slots[h].old
    }

    /// The old objects that a small collection starts from.
    pub fn remembered(&self) -> impl Iterator<Item = Handle> + '_ {
        self.remembered.iter().copied()
    }
}

impl Memory for Heap {
    fn alloc(&mut self, name: &str) -> Handle {
        let h = self.slots.put(Object {
            name: name.into(),
            refs: Vec::new(),
            marked: false,
            age: 0,
            old: false,
        });
        self.young.push(h);
        h
    }

    fn link(&mut self, from: Handle, to: Handle) {
        self.slots[from].refs.push(to);
        // The write barrier: a small collection
        // does not look into old objects.
        if self.is_old(from) && !self.is_old(to) {
            self.remembered.insert(from);
        }
    }

    fn unlink(&mut self, from: Handle, to: Handle) {
        remove_one(&mut self.slots[from].refs, to);
    }

    fn add_root(&mut self, h: Handle) {
        self.roots.push(h);
    }

    fn remove_root(&mut self, h: Handle) {
        remove_one(&mut self.roots, h);
    }

    fn name(&self, h: Handle) -> Option<&str> {
        self.slots.get(h).map(|object| object.name.as_str())
    }

    fn count(&self) -> usize {
        self.slots.used()
    }

    fn pauses(&self) -> &[usize] {
        &self.pauses
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An object that is old and has a root.
    fn old_object(heap: &mut Heap, name: &str) -> Handle {
        let h = heap.alloc(name);
        heap.add_root(h);
        while !heap.is_old(h) {
            heap.collect_young();
        }
        h
    }

    #[test]
    fn a_small_collection_deletes_young_garbage() {
        let mut heap = Heap::new();
        let cart = heap.alloc("cart");
        let text = heap.alloc("text of one answer");
        heap.add_root(cart);

        heap.collect_young();
        assert_eq!(heap.name(cart), Some("cart"));
        assert_eq!(heap.name(text), None);
    }

    /// The program still holds the object, so getting old must not change
    /// what its handle leads to, and a full collection must not take it.
    #[test]
    fn an_object_that_gets_old_keeps_its_handle() {
        let mut heap = Heap::new();
        let cart = heap.alloc("cart");
        heap.add_root(cart);

        heap.collect_young();
        assert!(!heap.is_old(cart));
        heap.collect_young();
        assert!(heap.is_old(cart));

        heap.collect_all();
        assert_eq!(heap.name(cart), Some("cart"));
    }

    /// Way 1: the program draws the arrow.
    #[test]
    fn the_only_arrow_to_a_young_object_can_come_from_an_old_one() {
        let mut heap = Heap::new();
        let shop = old_object(&mut heap, "shop");
        let cart = heap.alloc("cart");
        heap.link(shop, cart);

        heap.collect_young();
        assert_eq!(heap.name(cart), Some("cart"));
    }

    /// Way 2: the arrow is there, and then the object it starts from gets old.
    #[test]
    fn an_object_that_gets_old_keeps_its_young_child() {
        let mut heap = Heap::new();
        let cart = heap.alloc("cart");
        heap.add_root(cart);
        heap.collect_young();
        let book = heap.alloc("book");
        heap.link(cart, book);

        heap.collect_young();
        assert!(heap.is_old(cart) && !heap.is_old(book));
        assert_eq!(heap.remembered().collect::<Vec<_>>(), [cart]);

        heap.collect_young();
        assert_eq!(heap.name(book), Some("book"));
    }

    #[test]
    fn a_full_collection_does_not_forget_the_young_child_of_an_old_object() {
        let mut heap = Heap::new();
        let shop = old_object(&mut heap, "shop");
        let cart = heap.alloc("cart");
        heap.link(shop, cart);

        heap.collect_all();
        heap.collect_young();
        assert_eq!(heap.name(cart), Some("cart"));
    }

    #[test]
    fn an_old_object_is_forgotten_when_its_child_is_old_too() {
        let mut heap = Heap::new();
        let shop = old_object(&mut heap, "shop");
        let cart = heap.alloc("cart");
        heap.link(shop, cart);

        heap.collect_young();
        assert_eq!(heap.remembered().count(), 1);
        heap.collect_young();
        assert!(heap.is_old(cart));
        assert_eq!(heap.remembered().count(), 0);
    }

    /// What v1 is good for: the old objects cost nothing.
    #[test]
    fn a_small_collection_does_not_look_at_old_objects() {
        let stop = |old: usize| {
            let mut heap = Heap::new();
            for _ in 0..old {
                let h = heap.alloc("catalog");
                heap.add_root(h);
            }
            heap.collect_all();
            for _ in 0..10 {
                heap.alloc("text of one answer");
            }
            heap.collect_young();
            assert_eq!(heap.count(), old);
            *heap.pauses().last().unwrap()
        };
        assert_eq!(stop(100), 10);
        assert_eq!(stop(1000), 10);
    }

    /// The problem that is left: old garbage waits for the long stop.
    #[test]
    fn old_garbage_waits_for_a_full_collection() {
        let mut heap = Heap::new();
        let shop = old_object(&mut heap, "shop");
        heap.remove_root(shop);

        for _ in 0..5 {
            heap.collect_young();
        }
        assert_eq!(heap.name(shop), Some("shop"));
        heap.collect_all();
        assert_eq!(heap.name(shop), None);
    }
}
