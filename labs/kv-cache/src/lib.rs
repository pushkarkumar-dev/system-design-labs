//! # In-memory cache (Redis-lite)
//!
//! A cache keeps the answers that are asked for again and again. Four versions,
//! each in its own module, each runs:
//!
//! - `v0` — a map, and a time at which each key runs out.
//! - `v1` — the same map behind the network. It speaks RESP, the language of
//!   Redis, so every Redis client can use it.
//! - `v2` — a limit. When the cache is full, the key that was not used for the
//!   longest time has to go.
//! - `v3` — a log file. A restart plays it back, and the cache is warm again.
//!
//! The network code (`v1`) works with each of the caches: it only knows the
//! trait `Store`. The words of the protocol are in `resp`, and what the commands
//! do is in `command`.

use std::io;
use std::time::{SystemTime, UNIX_EPOCH};

pub mod command;
pub mod resp;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// A time of day: milliseconds since 1970.
pub type Millis = u64;

pub fn now() -> Millis {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as Millis)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    pub value: Vec<u8>,
    /// From this time on the key is gone. `None`: it stays until it is deleted.
    pub expires_at: Option<Millis>,
}

impl Entry {
    pub fn is_expired(&self, now: Millis) -> bool {
        self.expires_at.is_some_and(|end| now >= end)
    }
}

/// What a cache can do. Nobody in here looks at the clock: the caller says what
/// time it is, so a test can say it, too.
pub trait Store: Send {
    fn set(&mut self, key: &[u8], value: &[u8], expires_at: Option<Millis>, now: Millis) -> io::Result<()>;

    fn get(&mut self, key: &[u8], now: Millis) -> Option<Vec<u8>>;

    /// `true` if the key was there.
    fn del(&mut self, key: &[u8], now: Millis) -> io::Result<bool>;

    /// Gives a key a new end. `false` if there is no such key.
    fn expire(&mut self, key: &[u8], expires_at: Millis, now: Millis) -> io::Result<bool>;

    /// A look at a key that does not count as a use of it.
    fn peek(&self, key: &[u8], now: Millis) -> Option<&Entry>;

    /// How many keys take up memory. An expired key does, too, until somebody
    /// asks for it.
    fn len(&self) -> usize;

    fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// Called once a second (v3).
    fn sync(&mut self) -> io::Result<()> {
        Ok(())
    }
}
