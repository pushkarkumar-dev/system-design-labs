//! Turns a pattern into a machine of small states. Ken Thompson showed in 1968
//! how to do that. It is called an NFA, a nondeterministic finite automaton.
//!
//! `^(a+)+$` becomes this machine:
//!
//! ```text
//! AtStart --> Read a --> Split --> Split --> AtEnd --> Match
//!               ^          |         |
//!               +----------+---------+
//! ```
//!
//! Behind an `a`, both splits lead back to `Read a`. So there are two ways to
//! read the next `a`: once more in the inner loop, or a new round of the outer
//! one. The three versions differ in what they do with that.

use crate::pattern::{parse, Chars, Part};

use State::*;

/// What can stand in the machine. The numbers are the places of other states.
#[derive(Debug, Clone, PartialEq)]
pub enum State {
    /// Read one character that fits, and go on.
    Read(Chars, usize),
    /// Go on in two places. This reads nothing, like the two below.
    Split(usize, usize),
    /// Go on, but only at the start of the text.
    AtStart(usize),
    /// Go on, but only at the end of the text.
    AtEnd(usize),
    /// The pattern was found.
    Match,
}

/// `Match` is always the first state in the list.
pub const MATCH: usize = 0;

#[derive(Debug, Clone)]
pub struct Nfa {
    pub states: Vec<State>,
    /// Here it begins.
    pub start: usize,
}

impl Nfa {
    pub fn new(pattern: &str) -> Result<Self, String> {
        let part = parse(pattern)?;
        let mut nfa = Self { states: vec![Match], start: MATCH };
        nfa.start = nfa.build(&part, MATCH);
        Ok(nfa)
    }

    /// Build the states for one part of the pattern. It works from the end to
    /// the front, so `next`, the state behind this part, is there already.
    /// Returns the state where the part begins.
    fn build(&mut self, part: &Part, next: usize) -> usize {
        match part {
            Part::Char(chars) => self.put(Read(chars.clone(), next)),
            Part::Start => self.put(AtStart(next)),
            Part::End => self.put(AtEnd(next)),
            Part::Sequence(parts) => {
                parts.iter().rev().fold(next, |next, part| self.build(part, next))
            }
            Part::Either(a, b) => {
                let a = self.build(a, next);
                let b = self.build(b, next);
                self.put(Split(a, b))
            }
            Part::Maybe(part) => {
                let once = self.build(part, next);
                self.put(Split(once, next))
            }
            // A star asks before the first round, a plus only after it.
            Part::Star(part) => self.build_loop(part, next).1,
            Part::Plus(part) => self.build_loop(part, next).0,
        }
    }

    /// Behind each round stands a split: one more round, or go on. Returns the
    /// state where a round begins, and the split.
    fn build_loop(&mut self, part: &Part, next: usize) -> (usize, usize) {
        let split = self.put(Split(next, next));
        let round = self.build(part, split);
        self.states[split] = Split(round, next);
        (round, split)
    }

    fn put(&mut self, state: State) -> usize {
        self.states.push(state);
        self.states.len() - 1
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_ways_lead_from_an_a_to_the_next_one() {
        let nfa = Nfa::new("^(a+)+$").unwrap();
        let Read(a, _) = &nfa.states[4] else {
            panic!("{:?}", nfa.states)
        };
        let expected = [
            Match,
            AtEnd(0),
            Split(4, 1), // the outer loop: a new round, or go on
            Split(4, 2), // the inner loop: one more a, or go on
            Read(a.clone(), 3),
            AtStart(4),
        ];
        assert_eq!(nfa.states, expected);
        assert_eq!(nfa.start, 5);
    }

    #[test]
    fn every_character_of_the_pattern_makes_one_state_at_most() {
        for pattern in ["", "abc", "(a|b)*c?", "((a+)+)+", "^[a-z]+@[a-z]+$"] {
            let nfa = Nfa::new(pattern).unwrap();
            assert!(nfa.states.len() <= pattern.len() + 1, "{pattern}");
        }
    }
}
