//! # Garbage Collector
//!
//! A program makes objects, points them at each other and forgets them. A
//! garbage collector finds the ones that the program cannot reach any more,
//! and deletes them. Three versions, each in its own module, each runs:
//!
//! - `v0` — mark and sweep: the program stops while everything is looked at.
//! - `v1` — generations: most of the time only the young objects are looked at.
//! - `v2` — small steps: the program goes on between them.
//!
//! The program's side is the trait `Memory`. It is the same in every version,
//! so the same program runs on all three.

use std::ops::{Index, IndexMut};

pub mod v0;
pub mod v1;
pub mod v2;

/// The number of an object's slot. Having the number does not keep an object
/// alive. Only a root does, or an arrow from an object that is alive.
pub type Handle = usize;

/// What a program does with its memory.
pub trait Memory {
    /// Make an object. Nothing holds it yet, so add a root or an arrow.
    fn alloc(&mut self, name: &str) -> Handle;

    /// Draw an arrow: `from` points to `to` now.
    fn link(&mut self, from: Handle, to: Handle);

    /// Take one arrow away again.
    fn unlink(&mut self, from: Handle, to: Handle);

    /// A root is something the program can use directly, like a local variable.
    fn add_root(&mut self, h: Handle);
    fn remove_root(&mut self, h: Handle);

    /// The object in this slot, or None if the slot is free.
    fn name(&self, h: Handle) -> Option<&str>;

    /// How many objects take up memory, in use or not.
    fn count(&self) -> usize;

    /// One number for every stop of the program: how many looks it took.
    /// Following the arrows of an object is one look, sweeping a slot is one.
    fn pauses(&self) -> &[usize];
}

/// Numbered slots. A slot that is free again goes to the next new object. So
/// when an object is deleted by mistake, its handle soon leads to a stranger.
pub struct Slots<T> {
    slots: Vec<Option<T>>,
    free: Vec<Handle>,
}

impl<T> Slots<T> {
    pub fn new() -> Self {
        Self { slots: Vec::new(), free: Vec::new() }
    }

    pub fn put(&mut self, object: T) -> Handle {
        if let Some(h) = self.free.pop() {
            self.slots[h] = Some(object);
            return h;
        }
        self.slots.push(Some(object));
        self.slots.len() - 1
    }

    pub fn delete(&mut self, h: Handle) {
        self.slots[h] = None;
        self.free.push(h);
    }

    pub fn get(&self, h: Handle) -> Option<&T> {
        self.slots.get(h)?.as_ref()
    }

    pub fn get_mut(&mut self, h: Handle) -> Option<&mut T> {
        self.slots.get_mut(h)?.as_mut()
    }

    /// All slots, the free ones too.
    pub fn len(&self) -> usize {
        self.slots.len()
    }

    pub fn is_empty(&self) -> bool {
        self.slots.is_empty()
    }

    pub fn used(&self) -> usize {
        self.slots.len() - self.free.len()
    }
}

impl<T> Default for Slots<T> {
    fn default() -> Self {
        Self::new()
    }
}

/// `slots[h]` stops the program when the object is gone. In a correct
/// collector that never happens to an object that somebody still uses.
impl<T> Index<Handle> for Slots<T> {
    type Output = T;
    fn index(&self, h: Handle) -> &T {
        self.get(h).unwrap_or_else(|| panic!("object {h} was deleted, but it is still in use"))
    }
}

impl<T> IndexMut<Handle> for Slots<T> {
    fn index_mut(&mut self, h: Handle) -> &mut T {
        self.get_mut(h).unwrap_or_else(|| panic!("object {h} was deleted, but it is still in use"))
    }
}

/// Two variables, or two fields, can hold the same object. Take away one.
pub(crate) fn remove_one(list: &mut Vec<Handle>, h: Handle) {
    if let Some(at) = list.iter().position(|&x| x == h) {
        list.remove(at);
    }
}
