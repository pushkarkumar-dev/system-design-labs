//! # v0 — A map, and a time for each key
//!
//! Nothing runs in the background. A key that is over stays in the map until
//! somebody asks for it. Only then the cache notices, and removes it.
//!
//! The problem: the map lives inside one program. Every other program has to
//! ask the database again.

use std::collections::HashMap;
use std::io;

use crate::{Entry, Millis, Store};

#[derive(Default)]
pub struct Cache {
    entries: HashMap<Vec<u8>, Entry>,
}

impl Store for Cache {
    fn set(&mut self, key: &[u8], value: &[u8], expires_at: Option<Millis>, _now: Millis) -> io::Result<()> {
        let entry = Entry { value: value.to_vec(), expires_at };
        self.entries.insert(key.to_vec(), entry);
        Ok(())
    }

    fn get(&mut self, key: &[u8], now: Millis) -> Option<Vec<u8>> {
        let entry = self.entries.get(key)?;
        if entry.is_expired(now) {
            self.entries.remove(key);
            return None;
        }
        Some(entry.value.clone())
    }

    fn del(&mut self, key: &[u8], now: Millis) -> io::Result<bool> {
        let entry = self.entries.remove(key);
        Ok(entry.is_some_and(|entry| !entry.is_expired(now)))
    }

    fn expire(&mut self, key: &[u8], expires_at: Millis, now: Millis) -> io::Result<bool> {
        let entry = self.entries.get_mut(key).filter(|entry| !entry.is_expired(now));
        let Some(entry) = entry else { return Ok(false) };
        entry.expires_at = Some(expires_at);
        Ok(true)
    }

    fn peek(&self, key: &[u8], now: Millis) -> Option<&Entry> {
        self.entries.get(key).filter(|entry| !entry.is_expired(now))
    }

    fn len(&self) -> usize {
        self.entries.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_gone_exactly_when_its_time_is_over() {
        let mut cache = Cache::default();
        cache.set(b"seat", b"12A", Some(1_000), 0).unwrap();
        assert_eq!(cache.get(b"seat", 999), Some(b"12A".to_vec()));
        assert_eq!(cache.get(b"seat", 1_000), None);
        assert_eq!(cache.get(b"seat", 0), None, "it is gone, not hidden");
    }

    #[test]
    fn an_expired_key_takes_up_memory_until_somebody_asks_for_it() {
        let mut cache = Cache::default();
        cache.set(b"seat", b"12A", Some(1_000), 0).unwrap();
        assert_eq!(cache.peek(b"seat", 5_000), None);
        assert_eq!(cache.len(), 1);
        assert_eq!(cache.get(b"seat", 5_000), None);
        assert_eq!(cache.len(), 0);
    }

    #[test]
    fn an_expired_key_can_not_be_deleted_or_get_more_time() {
        let mut cache = Cache::default();
        cache.set(b"seat", b"12A", Some(1_000), 0).unwrap();
        assert!(cache.expire(b"seat", 2_000, 999).unwrap());
        assert!(!cache.expire(b"seat", 3_000, 2_000).unwrap());
        assert!(!cache.del(b"seat", 2_000).unwrap());
        assert!(!cache.expire(b"nobody", 3_000, 0).unwrap());
    }

    #[test]
    fn a_new_value_brings_its_own_time() {
        let mut cache = Cache::default();
        cache.set(b"seat", b"12A", Some(1_000), 0).unwrap();
        cache.set(b"seat", b"14C", None, 500).unwrap();
        assert_eq!(cache.get(b"seat", 1_000_000), Some(b"14C".to_vec()));
    }
}
