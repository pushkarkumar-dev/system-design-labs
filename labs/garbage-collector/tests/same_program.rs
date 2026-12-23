//! The same random program runs on all three versions. A simple model beside
//! it knows which objects are still in use, and checks two promises:
//!
//! 1. An object that the program can reach is never deleted.
//! 2. When everything was collected, nothing else is left.
//!
//! The program is random, but the same in every run: the seed is fixed.

use std::collections::BTreeSet;

use garbage_collector::{v0, v1, v2, Handle, Memory};

struct Dice(u64);

impl Dice {
    /// A number from 0 to `sides` - 1.
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    fn pick(&mut self, list: &[usize]) -> usize {
        list[self.roll(list.len())]
    }
}

/// What the program knows. Objects have a number that is never used twice.
#[derive(Default)]
struct Model {
    handles: Vec<Handle>,
    arrows: Vec<Vec<usize>>,
    roots: Vec<usize>,
}

impl Model {
    fn in_use(&self) -> Vec<usize> {
        let mut seen = BTreeSet::new();
        let mut todo = self.roots.clone();
        while let Some(id) = todo.pop() {
            if seen.insert(id) {
                todo.extend(&self.arrows[id]);
            }
        }
        seen.into_iter().collect()
    }
}

fn run<H: Memory>(
    seed: u64,
    mut heap: H,
    collect_some: impl Fn(&mut H, &mut Dice),
    collect_everything: impl Fn(&mut H),
) {
    let mut dice = Dice(seed);
    let mut model = Model::default();
    let mut used = Vec::new();
    for _ in 0..300 {
        match dice.roll(13) {
            // A new object, held by a variable or by an arrow only.
            0..=2 => {
                let id = model.handles.len();
                model.handles.push(heap.alloc(&id.to_string()));
                model.arrows.push(Vec::new());
                if used.is_empty() || dice.roll(3) == 0 {
                    heap.add_root(model.handles[id]);
                    model.roots.push(id);
                } else {
                    let from = dice.pick(&used);
                    heap.link(model.handles[from], model.handles[id]);
                    model.arrows[from].push(id);
                }
            }
            3 | 4 if !used.is_empty() => {
                let (from, to) = (dice.pick(&used), dice.pick(&used));
                heap.link(model.handles[from], model.handles[to]);
                model.arrows[from].push(to);
            }
            // Load an object into a variable.
            5 if !used.is_empty() => {
                let id = dice.pick(&used);
                heap.add_root(model.handles[id]);
                model.roots.push(id);
            }
            6 | 7 if !used.is_empty() => {
                let from = dice.pick(&used);
                if !model.arrows[from].is_empty() {
                    let at = dice.roll(model.arrows[from].len());
                    let to = model.arrows[from].remove(at);
                    heap.unlink(model.handles[from], model.handles[to]);
                }
            }
            // Programs do this all the time: hang an object somewhere else.
            8 if !used.is_empty() => {
                let (from, other) = (dice.pick(&used), dice.pick(&used));
                if let Some(to) = model.arrows[from].pop() {
                    heap.link(model.handles[other], model.handles[to]);
                    heap.unlink(model.handles[from], model.handles[to]);
                    model.arrows[other].push(to);
                }
            }
            9 if !model.roots.is_empty() => {
                let at = dice.roll(model.roots.len());
                let id = model.roots.remove(at);
                heap.remove_root(model.handles[id]);
            }
            _ => collect_some(&mut heap, &mut dice),
        }
        used = model.in_use();
        check(&heap, &model, &used, seed);
    }
    collect_everything(&mut heap);
    check(&heap, &model, &used, seed);
    assert_eq!(heap.count(), used.len(), "garbage is left, seed {seed}");
}

fn check<H: Memory>(heap: &H, model: &Model, used: &[usize], seed: u64) {
    for &id in used {
        let name = heap.name(model.handles[id]);
        assert_eq!(name, Some(id.to_string().as_str()), "object {id} is in use, seed {seed}");
    }
}

#[test]
fn v0_keeps_its_promises() {
    for seed in 1..=100 {
        run(seed, v0::Heap::new(), |heap, _| heap.collect(), |heap| heap.collect());
    }
}

#[test]
fn v1_keeps_its_promises() {
    for seed in 1..=100 {
        run(
            seed,
            v1::Heap::new(),
            |heap, dice| match dice.roll(8) {
                0 => heap.collect_all(),
                _ => heap.collect_young(),
            },
            |heap| heap.collect_all(),
        );
    }
}

#[test]
fn v2_keeps_its_promises() {
    for seed in 1..=100 {
        run(
            seed,
            v2::Heap::new(),
            |heap, dice| {
                let looks = 1 + dice.roll(4);
                heap.step(looks);
            },
            // The round that is running may keep some garbage, the next one doesn't.
            |heap| {
                while heap.step(10) {}
                while heap.step(10) {}
            },
        );
    }
}
