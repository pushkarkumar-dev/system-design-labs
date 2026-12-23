//! # v0 — Mark and sweep
//!
//! The program stops. The collector starts at the roots, follows every arrow
//! and marks what it finds. Then it walks over the whole memory: an object
//! without a mark cannot be reached by anybody, so it is deleted.
//!
//! Two objects that only point to each other are no problem. No arrow leads
//! from a root to them, so neither gets a mark. (Counting the arrows that
//! arrive at an object would keep both of them forever.)
//!
//! The problem: the program stands still until *everything* was looked at.
//! Twice as many objects, a stop twice as long. And most of the objects are
//! the same ones as last time. v1 leaves those alone.

use std::mem::take;

use crate::{remove_one, Handle, Memory, Slots};

pub struct Object {
    pub name: String,
    pub refs: Vec<Handle>,
    marked: bool,
}

#[derive(Default)]
pub struct Heap {
    slots: Slots<Object>,
    roots: Vec<Handle>,
    looks: usize,
    pauses: Vec<usize>,
}

impl Heap {
    pub fn new() -> Self {
        Self::default()
    }

    /// Stop the program, find what it can still reach, delete the rest.
    pub fn collect(&mut self) {
        self.mark();
        self.sweep();
        self.pauses.push(take(&mut self.looks));
    }

    /// Follow the arrows, starting at the roots.
    fn mark(&mut self) {
        let mut todo = self.roots.clone();
        while let Some(h) = todo.pop() {
            let object = &mut self.slots[h];
            if object.marked {
                continue;
            }
            object.marked = true;
            todo.extend(&object.refs);
            self.looks += 1;
        }
    }

    /// Walk over all slots. An object without a mark goes.
    fn sweep(&mut self) {
        for h in 0..self.slots.len() {
            self.looks += 1;
            let Some(object) = self.slots.get_mut(h) else {
                continue;
            };
            if object.marked {
                object.marked = false;
            } else {
                self.slots.delete(h);
            }
        }
    }
}

impl Memory for Heap {
    fn alloc(&mut self, name: &str) -> Handle {
        let object = Object { name: name.into(), refs: Vec::new(), marked: false };
        self.slots.put(object)
    }

    fn link(&mut self, from: Handle, to: Handle) {
        self.slots[from].refs.push(to);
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

    #[test]
    fn deletes_what_no_root_leads_to() {
        let mut heap = Heap::new();
        let cart = heap.alloc("cart");
        let forgotten = heap.alloc("forgotten");
        heap.add_root(cart);

        heap.collect();
        assert_eq!(heap.name(cart), Some("cart"));
        assert_eq!(heap.name(forgotten), None);
    }

    #[test]
    fn keeps_a_chain_that_hangs_on_a_root() {
        let mut heap = Heap::new();
        let shop = heap.alloc("shop");
        let cart = heap.alloc("cart");
        let book = heap.alloc("book");
        heap.add_root(shop);
        heap.link(shop, cart);
        heap.link(cart, book);

        heap.collect();
        assert_eq!(heap.count(), 3);

        heap.unlink(shop, cart);
        heap.collect();
        assert_eq!(heap.count(), 1, "the cart is gone, and the book with it");
    }

    #[test]
    fn two_objects_that_only_have_each_other_go() {
        let mut heap = Heap::new();
        let a = heap.alloc("a");
        let b = heap.alloc("b");
        heap.link(a, b);
        heap.link(b, a);
        heap.add_root(a);

        heap.collect();
        assert_eq!(heap.count(), 2);

        heap.remove_root(a);
        heap.collect();
        assert_eq!(heap.count(), 0);
    }

    #[test]
    fn a_free_slot_goes_to_the_next_object() {
        let mut heap = Heap::new();
        let first = heap.alloc("first");
        heap.collect();
        assert_eq!(heap.alloc("second"), first);
        assert_eq!(heap.name(first), Some("second"));
    }

    /// Two variables hold the same object, and one of them goes away.
    #[test]
    fn a_root_that_was_added_twice_is_removed_twice() {
        let mut heap = Heap::new();
        let cart = heap.alloc("cart");
        heap.add_root(cart);
        heap.add_root(cart);

        heap.remove_root(cart);
        heap.collect();
        assert_eq!(heap.name(cart), Some("cart"));

        heap.remove_root(cart);
        heap.collect();
        assert_eq!(heap.name(cart), None);
    }

    /// The problem of v0: the stop grows with the memory.
    #[test]
    fn ten_times_the_objects_is_ten_times_the_stop() {
        let stop = |objects: usize| {
            let mut heap = Heap::new();
            for _ in 0..objects {
                let h = heap.alloc("catalog");
                heap.add_root(h);
            }
            heap.collect();
            heap.pauses()[0]
        };
        assert_eq!(stop(100), 200, "one look to mark an object, one to sweep it");
        assert_eq!(stop(1000), 2000);
    }
}
