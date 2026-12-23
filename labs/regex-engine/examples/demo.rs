//! The same searches with all three versions, and how much work they were.
//! Run with: cargo run --example demo

use regex_engine::{v0, v1, v2, Engine};

/// The answer, and how often the engine looked at a state.
fn search(engine: &mut impl Engine, text: &str) -> String {
    match engine.is_match(text) {
        Ok(true) => format!("yes, {}", engine.looks()),
        Ok(false) => format!("no, {}", engine.looks()),
        Err(_) => "gave up".into(),
    }
}

fn row(what: &str, pattern: &str, text: &str) {
    let mut v2 = v2::Engine::new(pattern).unwrap();
    println!(
        "{what:<40}{:<16}{:<16}{:<16}{:<16}{} lists, {} steps",
        search(&mut v0::Engine::new(pattern).unwrap(), text),
        search(&mut v1::Engine::new(pattern).unwrap(), text),
        search(&mut v2, text),
        search(&mut v2, text),
        v2.lists(),
        v2.steps(),
    );
}

fn main() {
    let [v0, v1, v2, again] = ["v0", "v1", "v2", "v2 again"];
    println!("{:<40}{v0:<16}{v1:<16}{v2:<16}{again:<16}in the table of v2", "");

    println!("\nA normal pattern: {}", r"^\w+@\w+\.\w+$");
    row("ann@example.com", r"^\w+@\w+\.\w+$", "ann@example.com");
    row("ann at example.com", r"^\w+@\w+\.\w+$", "ann at example.com");

    println!("\nThe attack: ^(a+)+$");
    for n in [5, 10, 11, 12, 20] {
        row(&format!("{n} times a, then b"), "^(a+)+$", &("a".repeat(n) + "b"));
    }
    row("60 times a, and no b", "^(a+)+$", &"a".repeat(60));

    println!("\nA search from every character: [a-z]+[0-9]");
    for n in [100, 200, 400] {
        row(&format!("{n} letters"), "[a-z]+[0-9]", &"a".repeat(n));
    }

    println!("\nMany lists: a, then n times [ab], then c");
    let mut dice: u32 = 1;
    let mut letter = || {
        dice = dice.wrapping_mul(1103515245).wrapping_add(12345);
        if dice >> 16 & 1 == 0 { 'a' } else { 'b' }
    };
    let text: String = (0..20_000).map(|_| letter()).collect();
    for n in [2, 4, 8, 12] {
        let pattern = "a".to_string() + &"[ab]".repeat(n) + "c";
        row(&format!("n = {n}, 3000 letters"), &pattern, &text[..3000]);
    }
    let pattern = "a".to_string() + &"[ab]".repeat(12) + "c";
    row("n = 12, 20000 letters: too many", &pattern, &text);
}
