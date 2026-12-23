//! The pages of the story on the web page, and the same questions for all four versions.
//!
//! cargo run --example demo

use search_engine::{v0, v1, v2, v3, Hit};

const PAGES: [&str; 6] = [
    "How to bake bread. The dough rests in the oven for an hour, and the crust gets dark.",
    "A database index is a sorted list. With an index the database reads a few rows. \
     Without an index the database reads the whole table.",
    "Copy the database every night. A copy that nobody has tried is not a copy.",
    "At the end of a cook book is a list: apples on page 12, bread on page 40.",
    "A small index keeps the database fast.",
    "The last day of the course: the index, the database, the tools, and the list of the books.",
];

#[derive(Default)]
struct All {
    v0: v0::Index,
    v1: v1::Index,
    v2: v2::Index,
    v3: v3::Index,
}

impl All {
    fn add(&mut self, doc: u32, text: &str) {
        self.v0.add(doc, text);
        self.v1.add(doc, text);
        self.v2.add(doc, text);
        self.v3.add(doc, text);
    }

    fn ask(&self, query: &str) {
        let found = self.v0.search(query);
        println!("{query:?}");
        println!("  v0  {:?}, {} numbers read", found.docs, found.read);
        println!("  v1  {}", show(&self.v1.search(query, 4)));
        println!("  v2  {}", show(&self.v2.search(query, 4)));
        println!("  v3  {}", show(&self.v3.search(query, 4)));
    }
}

fn main() {
    let mut all = All::default();
    for (doc, text) in (1..).zip(PAGES) {
        all.add(doc, text);
    }
    all.ask("database index");
    all.ask("the index");

    // Page 7 says one word 40 times.
    println!("\nsomebody cheats");
    all.add(7, &("Cheap index! ".to_string() + &"database ".repeat(40)));
    all.ask("database index");

    // A word that is in every third of 30,000 documents.
    let list: Vec<_> = (1..=10_000).map(|i| v1::Entry { doc: i * 3, count: 1 + i % 4 }).collect();
    println!("\na list of 10,000 entries: {} bytes, packed {}", list.len() * 8, v3::pack(&list).len());
}

fn show(hits: &[Hit]) -> String {
    hits.iter().map(|hit| format!("{}: {:.2}", hit.doc, hit.score)).collect::<Vec<_>>().join("   ")
}
