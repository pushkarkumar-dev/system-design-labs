//! All versions have to give the same answer. A simple matcher that works in a
//! completely different way gives the right one: it asks each part of the
//! pattern where it can end.
//!
//! The patterns are random, but the same in every run: the seed is fixed.

use std::collections::BTreeSet;

use regex_engine::pattern::{parse, Part};
use regex_engine::{v0, v1, v2, Engine};

/// All places where this part can end, if it begins at one of `places`.
fn ends(part: &Part, text: &[char], places: BTreeSet<usize>) -> BTreeSet<usize> {
    match part {
        Part::Char(chars) => {
            let fits = |&at: &usize| at < text.len() && chars.fit(text[at]);
            places.into_iter().filter(fits).map(|at| at + 1).collect()
        }
        Part::Start => places.into_iter().filter(|&at| at == 0).collect(),
        Part::End => places.into_iter().filter(|&at| at == text.len()).collect(),
        Part::Sequence(parts) => parts.iter().fold(places, |places, part| ends(part, text, places)),
        Part::Either(a, b) => &ends(a, text, places.clone()) | &ends(b, text, places),
        Part::Maybe(part) => &places | &ends(part, text, places.clone()),
        Part::Star(part) => {
            let mut all = places;
            loop {
                let more = &all | &ends(part, text, all.clone());
                if more == all {
                    return all;
                }
                all = more;
            }
        }
        Part::Plus(part) => {
            let once = ends(part, text, places);
            ends(&Part::Star(part.clone()), text, once)
        }
    }
}

fn right_answer(pattern: &str, text: &str) -> bool {
    let text: Vec<char> = text.chars().collect();
    let everywhere = (0..=text.len()).collect();
    !ends(&parse(pattern).unwrap(), &text, everywhere).is_empty()
}

struct Dice(u64);

impl Dice {
    /// A number from 0 to `sides` - 1.
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    fn pattern(&mut self, depth: usize) -> String {
        if depth == 0 || self.roll(4) == 0 {
            return ["a", "b", "a", "b", ".", "[ab]", "[^a]", "^", "$", ""][self.roll(10)].into();
        }
        let a = self.pattern(depth - 1);
        let b = self.pattern(depth - 1);
        match self.roll(8) {
            0..=2 => a + &b,
            3 => format!("{a}|{b}"),
            4 => format!("({a}|{b})"),
            5 => format!("({a})*{b}"),
            6 => format!("({a})+{b}"),
            _ => format!("({a})?{b}"),
        }
    }

    fn text(&mut self) -> String {
        let length = self.roll(9);
        (0..length).map(|_| ['a', 'b', 'c'][self.roll(3)]).collect()
    }
}

#[test]
fn all_versions_give_the_right_answer() {
    let mut dice = Dice(1);
    let (mut yes, mut no, mut gave_up) = (0, 0, 0);
    for _ in 0..5000 {
        let pattern = dice.pattern(3);
        let mut v0 = v0::Engine::new(&pattern).unwrap();
        // Runs in a circle for patterns like (a*)*, so don't wait too long.
        v0.max_looks = 5000;
        let mut v1 = v1::Engine::new(&pattern).unwrap();
        let mut v2 = v2::Engine::new(&pattern).unwrap();
        // So few that the table is often thrown away in the middle of a search.
        v2.max_steps = 1 + dice.roll(20);
        for _ in 0..4 {
            let text = dice.text();
            let right = right_answer(&pattern, &text);
            match v0.is_match(&text) {
                Ok(answer) => assert_eq!(answer, right, "v0: {pattern:?} in {text:?}"),
                Err(_) => gave_up += 1,
            }
            assert_eq!(v1.is_match(&text), Ok(right), "v1: {pattern:?} in {text:?}");
            assert_eq!(v2.is_match(&text), Ok(right), "v2: {pattern:?} in {text:?}");
            if right {
                yes += 1;
            } else {
                no += 1;
            }
        }
    }
    // The test is only worth something if both answers come up often.
    assert!(yes > 5000 && no > 5000, "{yes} yes, {no} no");
    assert!(gave_up < 4000, "v0 gave up {gave_up} of 20,000 times");
}
