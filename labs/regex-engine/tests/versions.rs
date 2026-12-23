//! What each version can do, and what it can't.

use regex_engine::{v0, v1, v2, Engine, GaveUp};

fn search<E: Engine>(pattern: &str, text: &str) -> (Result<bool, GaveUp>, usize) {
    let mut engine = E::new(pattern).unwrap();
    let answer = engine.is_match(text);
    (answer, engine.looks())
}

/// `n` times an a, and then a b.
fn attack(n: usize) -> String {
    "a".repeat(n) + "b"
}

const EVIL: &str = "^(a+)+$";

#[test]
fn all_versions_answer_the_same_question() {
    for (pattern, text, answer) in [
        // Without ^ and $, the pattern can stand anywhere.
        ("b", "abc", true),
        ("(a+)+", "xab", true),
        ("^b", "abc", false),
        ("b$", "abc", false),
        // Each ^ and $ belongs to its own place in the pattern.
        ("^a|b$", "zaz", false),
        ("^a|b$", "azz", true),
        ("^a|b$", "zzb", true),
        ("a$b", "ab", false),
        ("a^b", "ab", false),
        ("^^a$$", "a", true),
        ("$^", "", true),
        // The empty text, and a pattern that matches it.
        ("", "", true),
        ("", "abc", true),
        ("a*", "", true),
        ("a+", "", false),
        ("a|", "", true),
        ("^()$", "", true),
        // Characters outside of ASCII.
        ("^.$", "é", true),
        ("^[α-ω]+$", "λογος", true),
        // Something real.
        (r"^\w+@\w+\.\w+$", "ann@example.com", true),
        (r"^\w+@\w+\.\w+$", "ann at example.com", false),
        ("^(foo|bar)+$", "foobarfoo", true),
        ("^(foo|bar)+$", "foobaz", false),
    ] {
        assert_eq!(search::<v0::Engine>(pattern, text).0, Ok(answer), "v0: {pattern} in {text}");
        assert_eq!(search::<v1::Engine>(pattern, text).0, Ok(answer), "v1: {pattern} in {text}");
        assert_eq!(search::<v2::Engine>(pattern, text).0, Ok(answer), "v2: {pattern} in {text}");
    }
}

#[test]
fn in_v0_every_a_doubles_the_work() {
    let looks: Vec<usize> = (10..=16).map(|n| search::<v0::Engine>(EVIL, &attack(n)).1).collect();
    for pair in looks.windows(2) {
        let growth = pair[1] as f64 / pair[0] as f64;
        assert!((1.95..=2.05).contains(&growth), "{looks:?}");
    }
}

#[test]
fn v0_gives_up_instead_of_running_for_years() {
    assert_eq!(search::<v0::Engine>(EVIL, &attack(60)).0, Err(GaveUp));
    assert_eq!(search::<v1::Engine>(EVIL, &attack(60)).0, Ok(false));
    assert_eq!(search::<v2::Engine>(EVIL, &attack(60)).0, Ok(false));
}

#[test]
fn v0_runs_in_a_circle_when_a_round_reads_nothing() {
    assert_eq!(search::<v0::Engine>("^(a*)*$", "b").0, Err(GaveUp));
    assert_eq!(search::<v1::Engine>("^(a*)*$", "b").0, Ok(false));
    assert_eq!(search::<v2::Engine>("^(a*)*$", "b").0, Ok(false));
}

#[test]
fn in_v1_every_a_costs_the_same() {
    let looks: Vec<usize> = (10..=16).map(|n| search::<v1::Engine>(EVIL, &attack(n)).1).collect();
    let steps: Vec<usize> = looks.windows(2).map(|pair| pair[1] - pair[0]).collect();
    assert!(steps.iter().all(|&step| step == steps[0]), "{looks:?}");
}

#[test]
fn in_v1_twice_the_text_is_twice_the_work_without_an_anchor_too() {
    let (answer, once) = search::<v1::Engine>("(a+)+b", &"a".repeat(1000));
    let (_, twice) = search::<v1::Engine>("(a+)+b", &"a".repeat(2000));
    assert_eq!(answer, Ok(false));
    assert!(twice <= 2 * once, "{once} and {twice}");
}

/// `n` letters without any order, the same in every run.
fn mixed(n: usize) -> String {
    let mut dice: u32 = 1;
    let mut letter = || {
        dice = dice.wrapping_mul(1103515245).wrapping_add(12345);
        if dice >> 16 & 1 == 0 { 'a' } else { 'b' }
    };
    (0..n).map(|_| letter()).collect()
}

#[test]
fn every_further_letter_doubles_the_lists_of_v2() {
    for (pattern, lists) in [("a[ab]c", 4), ("a[ab][ab]c", 8), ("a[ab][ab][ab]c", 16)] {
        let mut engine = v2::Engine::new(pattern).unwrap();
        assert_eq!(engine.is_match(&mixed(1000)), Ok(false));
        assert_eq!(engine.lists(), lists, "{pattern}");
    }
}

#[test]
fn the_table_of_v2_does_not_grow_without_end() {
    let pattern = "a".to_string() + &"[ab]".repeat(12) + "c";
    let mut engine = v2::Engine::new(&pattern).unwrap();
    engine.max_steps = 100;
    for _ in 0..3 {
        assert_eq!(engine.is_match(&mixed(1000)), Ok(false));
        assert!(engine.steps() <= 100 && engine.lists() <= 101);
    }
}

#[test]
fn v2_does_no_step_twice() {
    let mut engine = v2::Engine::new("[a-z]+[0-9]").unwrap();
    let text = "abcdefghijklmnopqrstuvwxyz".repeat(10);
    engine.is_match(&text).unwrap();
    let first = engine.looks();
    engine.is_match(&text).unwrap();
    // The second time, each character is one look into the table.
    assert_eq!(engine.looks(), 260);
    assert!(first > 260);
}
