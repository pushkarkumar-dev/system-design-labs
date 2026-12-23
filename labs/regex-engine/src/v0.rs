//! # v0 — Try one way, and go back
//!
//! At a split there are two ways. Take the first one, and write down the
//! second one. When a way ends nowhere, go back to the newest note and try
//! that one. This is called **backtracking**. Java, Python and JavaScript
//! search like this. It is simple, and quick on most patterns.
//!
//! But it learns nothing from a way that failed. `^(a+)+$` can read each `a`
//! in two ways: in the inner loop, or in a new round of the outer one. On
//! `aaab` all of them fail at the `b`, and it tries them all. So every
//! further `a` doubles the work: 12 of them need 20,490 looks, and 29 need
//! 2.7 billion. Somebody who may send you a text can keep your server busy
//! with 30 letters. This attack is called **ReDoS**.
//!
//! A second trap: in `(a*)*` a round can read nothing at all, and then this
//! engine runs in a circle. Real engines have a check for that.
//!
//! [`v1`](crate::v1) solves both.

use crate::nfa::{Nfa, State::*};
use crate::GaveUp;

/// Without a limit, the search for `^(a+)+$` in 60 letters would take years.
/// PHP has the same one: `pcre.backtrack_limit`, a million by default.
pub const MAX_LOOKS: usize = 1_000_000;

pub struct Engine {
    nfa: Nfa,
    looks: usize,
    pub max_looks: usize,
}

impl Engine {
    /// Does the pattern match, beginning at this character?
    fn match_from(&mut self, begin: usize, text: &[char]) -> Result<bool, GaveUp> {
        // The ways that are still open. The newest one comes next.
        let mut open = vec![(self.nfa.start, begin)];
        while let Some((state, at)) = open.pop() {
            self.looks += 1;
            if self.looks > self.max_looks {
                return Err(GaveUp);
            }
            match &self.nfa.states[state] {
                Match => return Ok(true),
                Split(first, second) => {
                    open.push((*second, at));
                    open.push((*first, at));
                }
                Read(chars, next) => {
                    if at < text.len() && chars.fit(text[at]) {
                        open.push((*next, at + 1));
                    }
                }
                AtStart(next) => {
                    if at == 0 {
                        open.push((*next, at));
                    }
                }
                AtEnd(next) => {
                    if at == text.len() {
                        open.push((*next, at));
                    }
                }
            }
        }
        Ok(false)
    }
}

impl crate::Engine for Engine {
    fn new(pattern: &str) -> Result<Self, String> {
        Ok(Self { nfa: Nfa::new(pattern)?, looks: 0, max_looks: MAX_LOOKS })
    }

    fn is_match(&mut self, text: &str) -> Result<bool, GaveUp> {
        self.looks = 0;
        let text: Vec<char> = text.chars().collect();
        for begin in 0..=text.len() {
            if self.match_from(begin, &text)? {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn looks(&self) -> usize {
        self.looks
    }
}
