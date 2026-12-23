//! The three versions, one after the other, and then the same day in a shop
//! on all of them.
//! Run with: cargo run

use garbage_collector::{v0, v1, v2, Handle, Memory};

fn main() {
    mark_and_sweep();
    generations();
    small_steps();
    a_day_in_the_shop();
}

/// How many objects are left, and how many looks the last stop took.
fn show(heap: &impl Memory, what: &str) {
    let last = heap.pauses().last().unwrap();
    println!("  {what:<44} objects {:>2}, last stop {last:>2} looks", heap.count());
}

fn mark_and_sweep() {
    println!("v0  mark and sweep");
    let mut heap = v0::Heap::new();
    let shop = heap.alloc("shop");
    let cart = heap.alloc("cart");
    let book = heap.alloc("book");
    heap.add_root(shop);
    heap.link(shop, cart);
    heap.link(cart, book);
    heap.link(book, cart); // these two point to each other

    heap.collect();
    show(&heap, "shop -> cart <-> book");
    heap.unlink(shop, cart);
    heap.collect();
    show(&heap, "the arrow from the shop is gone");
}

fn generations() {
    println!("v1  generations");
    let mut heap = v1::Heap::new();
    let shop = heap.alloc("shop");
    heap.add_root(shop);
    heap.collect_young();
    heap.collect_young();
    show(&heap, "the shop survived twice, so it is old");
    let cart = heap.alloc("cart");
    heap.link(shop, cart);
    heap.alloc("text of one answer");
    heap.collect_young();
    show(&heap, "the only arrow to the cart is an old one's");
    heap.unlink(shop, cart);
    heap.collect_all();
    show(&heap, "a full collection");
}

fn small_steps() {
    println!("v2  small steps");
    let mut heap = v2::Heap::new();
    let shop = heap.alloc("shop");
    let cart = heap.alloc("cart");
    let book = heap.alloc("book");
    heap.add_root(shop);
    heap.link(shop, cart);
    heap.link(cart, book);

    heap.step(1);
    let colors = |heap: &v2::Heap| {
        [(shop, "shop"), (cart, "cart"), (book, "book")]
            .map(|(h, name)| format!("{name} {:?}", heap.color(h).unwrap()))
            .join(", ")
    };
    println!("  after one step:         {}", colors(&heap));
    heap.link(shop, book);
    heap.unlink(cart, book);
    println!("  the book moves:         {}", colors(&heap));
    while heap.step(1) {}
    show(&heap, "the round is over");
}

/// 1,000 objects that stay, and 500 customers. Each needs five new objects
/// for a moment, and one customer in ten opens a cart that stays.
fn serve(heap: &mut impl Memory, shop: Handle, customer: usize) {
    let request = heap.alloc("request");
    heap.add_root(request);
    for _ in 0..4 {
        let part = heap.alloc("part of the answer");
        heap.link(request, part);
    }
    if customer % 10 == 0 {
        let cart = heap.alloc("cart");
        heap.link(shop, cart);
    }
    heap.remove_root(request);
}

fn day<H: Memory>(name: &str, mut heap: H, mut collect: impl FnMut(&mut H, usize)) {
    let shop = heap.alloc("shop");
    heap.add_root(shop);
    for _ in 0..1000 {
        let item = heap.alloc("catalog");
        heap.link(shop, item);
    }
    for customer in 1..=500 {
        serve(&mut heap, shop, customer);
        collect(&mut heap, customer);
    }
    let pauses = heap.pauses();
    println!(
        "  {name:<34}{:>6}{:>14}{:>12}",
        pauses.len(),
        pauses.iter().max().unwrap(),
        pauses.iter().sum::<usize>()
    );
}

fn a_day_in_the_shop() {
    println!("The same 500 customers on every version");
    println!("  {:<34}{:>6}{:>14}{:>12}", "", "stops", "longest stop", "all looks");
    day("v0, all of it every 20 customers", v0::Heap::new(), |heap, customer| {
        if customer % 20 == 0 {
            heap.collect();
        }
    });
    day("v1, every fifth one is full", v1::Heap::new(), |heap, customer| {
        if customer % 100 == 0 {
            heap.collect_all();
        } else if customer % 20 == 0 {
            heap.collect_young();
        }
    });
    day("v2, 60 looks after each customer", v2::Heap::new(), |heap, _| {
        heap.step(60);
    });
}
