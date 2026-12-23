//! Searches a pattern in a text with all three versions.
//! Run with: cargo run -- '^(a+)+$' aaaaaaaaaaaab

use regex_engine::{v0, v1, v2, Engine};

fn search<E: Engine>(name: &str, pattern: &str, text: &str) -> Result<(), String> {
    let mut engine = E::new(pattern)?;
    let answer = match engine.is_match(text) {
        Ok(true) => "match",
        Ok(false) => "no match",
        Err(_) => "gave up",
    };
    println!("{name}: {answer}, {} looks", engine.looks());
    Ok(())
}

fn main() -> Result<(), String> {
    let mut args = std::env::args().skip(1);
    let pattern = args.next().unwrap_or("^(a+)+$".into());
    let text = args.next().unwrap_or("aaaaaaaaaaaab".into());
    println!("{pattern} in {text:?}");
    search::<v0::Engine>("v0", &pattern, &text)?;
    search::<v1::Engine>("v1", &pattern, &text)?;
    search::<v2::Engine>("v2", &pattern, &text)
}
