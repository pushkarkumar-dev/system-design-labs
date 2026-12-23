//! # v2 — Small steps
//!
//! v0 does all its work in one long stop, and so does a full collection of v1.
//! Here the same work is cut into steps of at most `n` looks, and the program
//! goes on between two steps. So the collector needs to know how far it is.
//! Every object has a colour:
//!
//! - **White**: not found yet. When the marking is over, white means garbage.
//! - **Grey**: found, but nobody has followed its arrows yet.
//! - **Black**: done. Nobody looks at it again in this round.
//!
//! A round marks until no object is grey, and then sweeps slot after slot.
//!
//! The trap: the program changes arrows while the marking is half done. It
//! hangs a white object on a black one, and takes the old arrow away. The
//! collector never comes back to the black object, so the white one stays
//! white and is deleted, although it is in use. The rule that prevents it:
//! *no black object points to a white one*. `link` keeps that rule: this is
//! the write barrier. A new root and a new object need the same care.
//!
//! The price: a look at the colour with every `link`, and an object that is
//! dropped in the middle of a round may stay until the next round is over.
//! Two things are not cut into pieces here: the roots are looked at in one go,
//! and an object with a million arrows still counts as one look.

use crate::{remove_one, Handle, Memory, Slots};

use Color::*;
use Phase::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Color {
    White,
    Grey,
    Black,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Phase {
    #[default]
    Idle,
    Mark,
    Sweep,
}

pub struct Object {
    pub name: String,
    pub refs: Vec<Handle>,
    color: Color,
}

#[derive(Default)]
pub struct Heap {
    slots: Slots<Object>,
    roots: Vec<Handle>,
    phase: Phase,
    /// The grey objects: their arrows still have to be followed.
    grey: Vec<Handle>,
    /// The slots below this number still have to be swept.
    to_sweep: usize,
    pauses: Vec<usize>,
}

impl Heap {
    pub fn new() -> Self {
        Self::default()
    }

    /// One short stop of at most `n` looks. The first step starts a round.
    /// Returns false when the round is over.
    pub fn step(&mut self, n: usize) -> bool {
        if self.phase == Idle {
            self.start();
        }
        let mut looks = 0;
        while looks < n && self.phase != Idle {
            match self.phase {
                Mark => self.mark_next(),
                _ => self.sweep_next(),
            }
            looks += 1;
        }
        self.pauses.push(looks);
        self.phase != Idle
    }

    /// Only the roots turn grey. Everything else is white already.
    fn start(&mut self) {
        self.phase = Mark;
        for root in self.roots.clone() {
            self.shade(root);
        }
    }

    /// Take one grey object and follow its arrows.
    fn mark_next(&mut self) {
        let Some(h) = self.grey.pop() else {
            // All that is in use was found.
            self.phase = Sweep;
            self.to_sweep = self.slots.len();
            return;
        };
        for to in self.slots[h].refs.clone() {
            self.shade(to);
        }
        self.slots[h].color = Black;
    }

    /// Sweep one slot. This goes from the last slot to the first, so slots
    /// that are added in the meantime don't make the round longer.
    fn sweep_next(&mut self) {
        if self.to_sweep == 0 {
            self.phase = Idle;
            return;
        }
        self.to_sweep -= 1;
        let h = self.to_sweep;
        match self.color(h) {
            Some(White) => self.slots.delete(h),
            // White again, ready for the next round.
            Some(_) => self.slots[h].color = White,
            None => {}
        }
    }

    /// White turns grey: this object is in use.
    fn shade(&mut self, h: Handle) {
        if self.slots[h].color == White {
            self.slots[h].color = Grey;
            self.grey.push(h);
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// None if the slot is free.
    pub fn color(&self, h: Handle) -> Option<Color> {
        self.slots.get(h).map(|object| object.color)
    }
}

impl Memory for Heap {
    fn alloc(&mut self, name: &str) -> Handle {
        let h = self.slots.put(Object {
            name: name.into(),
            refs: Vec::new(),
            color: White,
        });
        // Born in the middle of a round: nobody will
        // look for it, so the sweep must leave it alone.
        if self.phase == Mark || h < self.to_sweep {
            self.slots[h].color = Black;
        }
        h
    }

    fn link(&mut self, from: Handle, to: Handle) {
        self.slots[from].refs.push(to);
        // The write barrier: nobody looks at a
        // black object again in this round.
        let color = self.slots[from].color;
        if self.phase == Mark && color == Black {
            self.shade(to);
        }
    }

    fn unlink(&mut self, from: Handle, to: Handle) {
        remove_one(&mut self.slots[from].refs, to);
    }

    fn add_root(&mut self, h: Handle) {
        self.roots.push(h);
        // The roots were looked at when the round started.
        if self.phase == Mark {
            self.shade(h);
        }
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

    fn finish_the_round(heap: &mut Heap) {
        while heap.step(1) {}
    }

    /// shop -> cart -> book, and the marking has done the shop only.
    fn half_marked() -> (Heap, Handle, Handle, Handle) {
        let mut heap = Heap::new();
        let shop = heap.alloc("shop");
        let cart = heap.alloc("cart");
        let book = heap.alloc("book");
        heap.add_root(shop);
        heap.link(shop, cart);
        heap.link(cart, book);
        heap.step(1);
        assert_eq!(heap.color(shop), Some(Black));
        assert_eq!(heap.color(cart), Some(Grey));
        assert_eq!(heap.color(book), Some(White));
        (heap, shop, cart, book)
    }

    #[test]
    fn a_round_deletes_garbage_and_keeps_the_rest() {
        let (mut heap, shop, cart, book) = half_marked();
        let forgotten = heap.alloc("forgotten");
        finish_the_round(&mut heap);
        finish_the_round(&mut heap);
        for h in [shop, cart, book] {
            assert_eq!(heap.color(h), Some(White), "ready for the next round");
        }
        assert_eq!(heap.name(forgotten), None);
    }

    #[test]
    fn two_objects_that_only_have_each_other_go() {
        let mut heap = Heap::new();
        let a = heap.alloc("a");
        let b = heap.alloc("b");
        heap.link(a, b);
        heap.link(b, a);
        finish_the_round(&mut heap);
        assert_eq!(heap.count(), 0);
    }

    /// The book moves from the grey cart to the black shop.
    #[test]
    fn the_last_arrow_can_move_to_a_black_object() {
        let (mut heap, shop, cart, book) = half_marked();
        heap.link(shop, book);
        heap.unlink(cart, book);

        finish_the_round(&mut heap);
        assert_eq!(heap.name(book), Some("book"));
    }

    /// The program takes the book out of the cart and keeps it in a variable.
    #[test]
    fn a_new_root_in_the_middle_of_the_marking_counts() {
        let (mut heap, _, cart, book) = half_marked();
        heap.add_root(book);
        heap.unlink(cart, book);

        finish_the_round(&mut heap);
        assert_eq!(heap.name(book), Some("book"));
    }

    /// An object can be born at any moment of a round, and in a slot that the
    /// sweep has passed or has not passed. It has to survive, and its colour
    /// must be right for the next round as well.
    #[test]
    fn an_object_born_in_the_middle_of_a_round_stays() {
        for steps in 0..12 {
            let mut heap = Heap::new();
            let shop = heap.alloc("shop");
            heap.add_root(shop);
            for _ in 0..4 {
                heap.alloc("garbage");
            }
            for _ in 0..steps {
                heap.step(1);
            }
            let cart = heap.alloc("cart");
            let book = heap.alloc("book");
            heap.link(cart, book);
            heap.link(shop, cart);

            for round in 1..=3 {
                finish_the_round(&mut heap);
                assert_eq!(heap.name(cart), Some("cart"), "after {steps} steps, round {round}");
                assert_eq!(heap.name(book), Some("book"), "after {steps} steps, round {round}");
            }
            assert_eq!(heap.count(), 3);
        }
    }

    /// What v2 is good for: no stop is longer than `n`, however many objects
    /// there are. That goes for the start and for the sweep, too.
    #[test]
    fn no_stop_is_longer_than_n_looks() {
        for objects in [100, 1000] {
            let mut heap = Heap::new();
            let shop = heap.alloc("shop");
            heap.add_root(shop);
            for _ in 0..objects {
                let h = heap.alloc("catalog");
                heap.link(shop, h);
                heap.alloc("garbage");
            }
            while heap.step(10) {}
            assert_eq!(heap.count(), objects + 1);
            assert_eq!(heap.pauses().iter().max(), Some(&10));
        }
    }

    /// The price of small steps.
    #[test]
    fn garbage_dropped_in_the_middle_of_a_round_stays_until_the_next() {
        let (mut heap, shop, cart, _) = half_marked();
        heap.unlink(shop, cart);

        finish_the_round(&mut heap);
        assert_eq!(heap.name(cart), Some("cart"), "it was grey already");
        finish_the_round(&mut heap);
        assert_eq!(heap.name(cart), None);
    }
}
