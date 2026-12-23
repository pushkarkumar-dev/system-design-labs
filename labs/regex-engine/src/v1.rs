//! # v1 — All ways at once
//!
//! [`v0`](crate::v0) follows one way at a time. Here a list holds all the
//! states where the search could be right now. Every character is read once,
//! by all of them together, and that gives the next list.
//!
//! The trick: a state stands in the list **once**, however many ways lead to
//! it. What comes afterwards is the same for all of them. So the list can't get
//! longer than the few states that the pattern has, and twice the text is twice
//! the work. No pattern and no text can break that.
//!
//! The pattern can begin at every character. v0 starts a new search for each
//! one. Here the first state just goes into every list.
//!
//! What is left: the lists repeat. In a long word, `[a-z]+` makes the same
//! list for each letter, and builds it from scratch every time.
//! [`v2`](crate::v2) solves that.

use crate::nfa::{Nfa, State::*, MATCH};
use crate::GaveUp;

/// `^` and `$` read nothing. They only want to know where the search is.
#[derive(Clone, Copy)]
struct Place {
    start: bool,
    end: bool,
}

/// All states that read the next character. `last`: is it the last one of the
/// text? Returns the list behind this character.
pub(crate) fn step(nfa: &Nfa, active: &[usize], c: char, last: bool) -> Vec<usize> {
    let place = Place { start: false, end: last };
    let mut next = vec![];
    for &state in active {
        if let Read(chars, to) = &nfa.states[state] {
            if chars.fit(c) {
                add(nfa, &mut next, *to, place);
            }
        }
    }
    // The pattern can begin here as well.
    add(nfa, &mut next, nfa.start, place);
    next
}

/// The list before the first character.
pub(crate) fn begin(nfa: &Nfa, text_is_empty: bool) -> Vec<usize> {
    let mut active = vec![];
    let place = Place { start: true, end: text_is_empty };
    add(nfa, &mut active, nfa.start, place);
    active
}

/// Put a state into the list, with all states that it leads to without
/// reading a character.
fn add(nfa: &Nfa, active: &mut Vec<usize>, state: usize, place: Place) {
    if active.contains(&state) {
        return;
    }
    active.push(state);
    match nfa.states[state] {
        Split(first, second) => {
            add(nfa, active, first, place);
            add(nfa, active, second, place);
        }
        AtStart(next) if place.start => add(nfa, active, next, place),
        AtEnd(next) if place.end => add(nfa, active, next, place),
        _ => {}
    }
}

pub struct Engine {
    nfa: Nfa,
    looks: usize,
}

impl crate::Engine for Engine {
    fn new(pattern: &str) -> Result<Self, String> {
        Ok(Self { nfa: Nfa::new(pattern)?, looks: 0 })
    }

    fn is_match(&mut self, text: &str) -> Result<bool, GaveUp> {
        let mut active = begin(&self.nfa, text.is_empty());
        self.looks = active.len();
        let mut chars = text.chars().peekable();
        while let Some(c) = chars.next() {
            if active.contains(&MATCH) {
                break;
            }
            let last = chars.peek().is_none();
            active = step(&self.nfa, &active, c, last);
            self.looks += active.len();
        }
        Ok(active.contains(&MATCH))
    }

    fn looks(&self) -> usize {
        self.looks
    }
}
