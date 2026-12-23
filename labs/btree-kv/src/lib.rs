//! # A key-value store on a B+tree
//!
//! Four versions, each in its own module, each runs:
//!
//! - `v0` — the pages are in memory. A restart forgets everything.
//! - `v1` — the pages are in a file. A power cut in a split loses old records.
//! - `v2` — a write-ahead log: the new pages go there first. The file only grows.
//! - `v3` — a page that is left over after a delete is used again.
//!
//! The tree itself is the same in all of them: `tree` searches, inserts and
//! splits, and `page` is one page and its bytes. v1, v2 and v3 write the same
//! file. The HTTP server (main.rs) uses v3.
//!
//! `disk` has a computer in memory whose power can fail, and `check` reads a whole
//! tree and says what is wrong with it. The tests are built on these two.

pub mod check;
pub mod disk;
pub mod page;
pub mod tree;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

pub(crate) fn failed_before() -> std::io::Error {
    std::io::Error::other("an earlier write failed: open the tree again, that reads what is really there")
}
