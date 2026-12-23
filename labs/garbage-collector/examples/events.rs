//! The same events on all three versions: what is left, and how long did the
//! program stand still?
//! Run with: cargo run --example events

use garbage_collector::{v0, v1, v2, Handle, Memory};

/// One version, and its everyday collection: v0 collects everything, v1 the
/// young objects, v2 runs a round in steps of 10 looks.
trait Version: Memory + Default {
    fn collect(&mut self);

    /// Collect until every object that is in use counts as old.
    fn settle(&mut self) {
        self.collect();
        self.collect();
    }
}

impl Version for v0::Heap {
    fn collect(&mut self) {
        v0::Heap::collect(self);
    }
}

impl Version for v1::Heap {
    fn collect(&mut self) {
        self.collect_young();
    }
}

impl Version for v2::Heap {
    fn collect(&mut self) {
        while self.step(10) {}
    }
}

fn shop<V: Version>() -> (V, Handle) {
    let mut heap = V::default();
    let shop = heap.alloc("shop");
    heap.add_root(shop);
    (heap, shop)
}

/// How many collections does it take until the object is gone?
fn collections_until_gone<V: Version>(heap: &mut V, h: Handle) -> String {
    for n in 1..=5 {
        heap.collect();
        if heap.name(h).is_none() {
            return format!("gone after {n}");
        }
    }
    "still there after 5".into()
}

/// An old object gets the only arrow to a new one.
fn old_to_new<V: Version>() -> String {
    let (mut heap, shop) = shop::<V>();
    heap.settle();
    let cart = heap.alloc("cart");
    heap.link(shop, cart);
    heap.collect();
    heap.name(cart).map_or("LOST".into(), |_| "kept".into())
}

/// Two objects point to each other, and the shop forgets them.
fn ring<V: Version>() -> String {
    let (mut heap, shop) = shop::<V>();
    let a = heap.alloc("a");
    let b = heap.alloc("b");
    heap.link(shop, a);
    heap.link(a, b);
    heap.link(b, a);
    heap.unlink(shop, a);
    collections_until_gone(&mut heap, a)
}

/// An object that has been there for a while is forgotten.
fn old_garbage<V: Version>() -> String {
    let (mut heap, shop) = shop::<V>();
    let cart = heap.alloc("cart");
    heap.link(shop, cart);
    heap.settle();
    heap.unlink(shop, cart);
    collections_until_gone(&mut heap, cart)
}

/// The longest stop, with this many old objects and 10 pieces of garbage.
fn longest_stop<V: Version>(objects: usize) -> String {
    let (mut heap, shop) = shop::<V>();
    for _ in 1..objects {
        let item = heap.alloc("catalog");
        heap.link(shop, item);
    }
    heap.settle();
    let before = heap.pauses().len();
    for _ in 0..10 {
        heap.alloc("garbage");
    }
    heap.collect();
    format!("{} looks", heap.pauses()[before..].iter().max().unwrap())
}

fn row(event: &str, outcomes: [String; 3]) {
    let [v0, v1, v2] = outcomes;
    println!("{event:<38}{v0:<22}{v1:<22}{v2}");
}

fn main() {
    row("", ["v0", "v1, small", "v2, steps of 10"].map(String::from));
    row(
        "the only arrow comes from an old one",
        [old_to_new::<v0::Heap>(), old_to_new::<v1::Heap>(), old_to_new::<v2::Heap>()],
    );
    row(
        "two that only have each other",
        [ring::<v0::Heap>(), ring::<v1::Heap>(), ring::<v2::Heap>()],
    );
    row(
        "an old object is forgotten",
        [old_garbage::<v0::Heap>(), old_garbage::<v1::Heap>(), old_garbage::<v2::Heap>()],
    );
    for objects in [100, 1000] {
        row(
            &format!("longest stop, {objects} old objects"),
            [
                longest_stop::<v0::Heap>(objects),
                longest_stop::<v1::Heap>(objects),
                longest_stop::<v2::Heap>(objects),
            ],
        );
    }

    // Only v2 lets the program run in the middle of a collection.
    println!("\nv2, in the middle of the marking");
    let half_marked = || {
        let (mut heap, shop) = shop::<v2::Heap>();
        let cart = heap.alloc("cart");
        let book = heap.alloc("book");
        heap.link(shop, cart);
        heap.link(cart, book);
        heap.step(1); // the shop is black, the cart grey, the book white
        (heap, shop, cart, book)
    };
    let (mut heap, shop, cart, book) = half_marked();
    heap.link(shop, book);
    heap.unlink(cart, book);
    heap.collect();
    let outcome = heap.name(book).map_or("LOST", |_| "kept");
    println!("the last arrow moves to a black object: {outcome}");
    let (mut heap, shop, cart, _) = half_marked();
    heap.unlink(shop, cart);
    println!("the cart is forgotten:                  {}", collections_until_gone(&mut heap, cart));
}
