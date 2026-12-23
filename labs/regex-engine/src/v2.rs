//! # v2 — Remember every step
//!
//! [`v1`](crate::v1) builds the same lists again and again. Here every list
//! that comes up gets a number, and a table remembers which list follows on
//! which character. The first time costs as much as in v1. After that, a
//! character is one look into the table.
//!
//! A machine that is always in exactly one state is called a **DFA**, a
//! deterministic finite automaton. One could build the whole table before the
//! first search. But `a[ab][ab]c` has to know for each of the last three
//! letters whether it was an `a`. That makes 8 lists, and every further `[ab]`
//! doubles them: with 20 there are more than two million. Built during the
//! search, the table only gets the lists that really come up.
//!
//! It still grows with the text, so there is a limit: when the table is full,
//! it is thrown away, and a new one begins. RE2, the engine of Google, does
//! the same.
//!
//! What it can't do: `(a)\1` wants the same text a second time. A list of
//! states doesn't know what was read, so no machine of this kind can match
//! that. Java, Python and JavaScript can, and pay with v0.

use std::collections::HashMap;

use crate::nfa::{Nfa, MATCH};
use crate::v1::{begin, step};
use crate::GaveUp;

/// How many steps the table can hold.
pub const MAX_STEPS: usize = 10_000;

pub struct Engine {
    nfa: Nfa,
    /// All lists of active states that came up so far. Each one is sorted, so
    /// `Match` stands in front.
    lists: Vec<Vec<usize>>,
    numbers: HashMap<Vec<usize>, usize>,
    /// Which list follows. The key: the number of a list, the next character,
    /// and whether it is the last one of the text.
    table: HashMap<(usize, char, bool), usize>,
    looks: usize,
    pub max_steps: usize,
}

impl Engine {
    fn next(&mut self, list: usize, c: char, last: bool) -> usize {
        self.looks += 1;
        if let Some(&known) = self.table.get(&(list, c, last)) {
            return known;
        }
        // The first time: do the step of v1, and remember it.
        let states = step(&self.nfa, &self.lists[list], c, last);
        self.looks += states.len();
        if self.table.len() >= self.max_steps {
            // Full. Forget everything, and begin a new table.
            self.table.clear();
            self.lists.clear();
            self.numbers.clear();
            return self.number_of(states);
        }
        let next = self.number_of(states);
        self.table.insert((list, c, last), next);
        next
    }

    /// The same states always get the same number.
    fn number_of(&mut self, mut states: Vec<usize>) -> usize {
        states.sort();
        if let Some(&known) = self.numbers.get(&states) {
            return known;
        }
        let number = self.lists.len();
        self.lists.push(states.clone());
        self.numbers.insert(states, number);
        number
    }

    /// How many different lists came up.
    pub fn lists(&self) -> usize {
        self.lists.len()
    }

    /// How many steps are in the table.
    pub fn steps(&self) -> usize {
        self.table.len()
    }
}

impl crate::Engine for Engine {
    fn new(pattern: &str) -> Result<Self, String> {
        Ok(Self {
            nfa: Nfa::new(pattern)?,
            lists: vec![],
            numbers: HashMap::new(),
            table: HashMap::new(),
            looks: 0,
            max_steps: MAX_STEPS,
        })
    }

    fn is_match(&mut self, text: &str) -> Result<bool, GaveUp> {
        self.looks = 0;
        let states = begin(&self.nfa, text.is_empty());
        let mut list = self.number_of(states);
        let mut chars = text.chars().peekable();
        while let Some(c) = chars.next() {
            if self.lists[list][0] == MATCH {
                break;
            }
            let last = chars.peek().is_none();
            list = self.next(list, c, last);
        }
        Ok(self.lists[list][0] == MATCH)
    }

    fn looks(&self) -> usize {
        self.looks
    }
}
