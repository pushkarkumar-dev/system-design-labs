//! # Regex engine
//!
//! Three ways to answer the same question: does this pattern match somewhere
//! in this text?
//!
//! - [`v0`]: try one way, and go back if it fails. Quick on most patterns, and
//!   hopeless on a few
//! - [`v1`]: follow all ways at once, and read every character only once
//! - [`v2`]: remember every step of v1, so that it is done only once
//!
//! All three run on the same machine of small states. [`pattern`] reads the
//! pattern, and [`nfa`] builds the machine.

pub mod nfa;
pub mod pattern;
pub mod v0;
pub mod v1;
pub mod v2;

/// The search took too long, so there is no answer. Only v0 gives up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GaveUp;

/// What every version can do, so that the same search runs on all of them.
pub trait Engine: Sized {
    /// Returns a message if the pattern is wrong or not supported.
    fn new(pattern: &str) -> Result<Self, String>;

    /// Does the pattern match somewhere in the text?
    fn is_match(&mut self, text: &str) -> Result<bool, GaveUp>;

    /// The work of the last search: how often it looked at a state.
    fn looks(&self) -> usize;
}
