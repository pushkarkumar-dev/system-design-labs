//! # v2 — A limit
//!
//! The cache holds at most `max_keys` keys. When it is full, a new key takes the
//! place of an old one: the one that nobody has used for the longest time (LRU,
//! least recently used). Reading a key counts as using it.
//!
//! To find it, `make_room` looks at every key. That is short to read and slow
//! for a big cache. Redis looks at five random keys and takes the oldest of them.
//!
//! The problem: a restart empties the cache. Every program asks the database
//! again, all at the same moment.

use std::collections::HashMap;
use std::io;

use crate::{Entry, Millis, Store};

struct Slot {
    entry: Entry,
    /// Every use of the cache has a number. This is the last one for this key.
    last_use: u64,
}

pub struct Cache {
    slots: HashMap<Vec<u8>, Slot>,
    max_keys: usize,
    uses: u64,
}

impl Cache {
    pub fn new(max_keys: usize) -> Self {
        Self { slots: HashMap::new(), max_keys: max_keys.max(1), uses: 0 }
    }

    /// Gives back the key that had to go, if there was one.
    pub fn set(&mut self, key: &[u8], value: &[u8], expires_at: Option<Millis>, now: Millis) -> Option<Vec<u8>> {
        let mut evicted = None;
        if !self.slots.contains_key(key) && self.slots.len() >= self.max_keys {
            evicted = self.make_room(now);
        }
        self.uses += 1;
        let entry = Entry { value: value.to_vec(), expires_at };
        self.slots.insert(key.to_vec(), Slot { entry, last_use: self.uses });
        evicted
    }

    /// Removes an expired key, or else the one with the oldest last use.
    fn make_room(&mut self, now: Millis) -> Option<Vec<u8>> {
        let (key, _) = self.slots.iter().min_by_key(|(_, slot)| {
            let alive = !slot.entry.is_expired(now);
            (alive, slot.last_use)
        })?;
        let key = key.clone();
        self.slots.remove(&key);
        Some(key)
    }

    /// Sets another limit. Gives back the keys that had to go for it.
    pub fn limit(&mut self, max_keys: usize, now: Millis) -> Vec<Vec<u8>> {
        self.max_keys = max_keys.max(1);
        self.slots.retain(|_, slot| !slot.entry.is_expired(now));

        let mut oldest: Vec<_> = self.slots.iter().map(|(key, slot)| (slot.last_use, key.clone())).collect();
        oldest.sort();
        oldest.truncate(oldest.len().saturating_sub(self.max_keys));
        for (_, key) in &oldest {
            self.slots.remove(key);
        }
        oldest.into_iter().map(|(_, key)| key).collect()
    }
}

impl Store for Cache {
    fn set(&mut self, key: &[u8], value: &[u8], expires_at: Option<Millis>, now: Millis) -> io::Result<()> {
        self.set(key, value, expires_at, now);
        Ok(())
    }

    fn get(&mut self, key: &[u8], now: Millis) -> Option<Vec<u8>> {
        let slot = self.slots.get_mut(key)?;
        if slot.entry.is_expired(now) {
            self.slots.remove(key);
            return None;
        }
        self.uses += 1;
        slot.last_use = self.uses;
        Some(slot.entry.value.clone())
    }

    fn del(&mut self, key: &[u8], now: Millis) -> io::Result<bool> {
        let slot = self.slots.remove(key);
        Ok(slot.is_some_and(|slot| !slot.entry.is_expired(now)))
    }

    fn expire(&mut self, key: &[u8], expires_at: Millis, now: Millis) -> io::Result<bool> {
        let slot = self.slots.get_mut(key).filter(|slot| !slot.entry.is_expired(now));
        let Some(slot) = slot else { return Ok(false) };
        slot.entry.expires_at = Some(expires_at);
        Ok(true)
    }

    fn peek(&self, key: &[u8], now: Millis) -> Option<&Entry> {
        self.slots.get(key).map(|slot| &slot.entry).filter(|entry| !entry.is_expired(now))
    }

    fn len(&self) -> usize {
        self.slots.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn full() -> Cache {
        let mut cache = Cache::new(3);
        for key in [b"a", b"b", b"c"] {
            assert_eq!(cache.set(key, b"1", None, 0), None);
        }
        cache
    }

    #[test]
    fn the_key_that_was_not_used_for_the_longest_time_goes() {
        let mut cache = full();
        cache.get(b"a", 0); // now b is the oldest
        assert_eq!(cache.set(b"d", b"1", None, 0), Some(b"b".to_vec()));
        cache.set(b"c", b"2", None, 0); // a write is a use, too
        assert_eq!(cache.set(b"e", b"1", None, 0), Some(b"a".to_vec()));
        assert_eq!(cache.len(), 3);
    }

    #[test]
    fn a_new_value_for_an_old_key_pushes_nobody_out() {
        let mut cache = full();
        assert_eq!(cache.set(b"b", b"2", None, 0), None);
        assert_eq!(cache.len(), 3);
    }

    #[test]
    fn looking_at_a_key_is_not_a_use() {
        let mut cache = full();
        cache.peek(b"a", 0);
        cache.expire(b"a", 1_000, 0).unwrap();
        assert_eq!(cache.set(b"d", b"1", None, 0), Some(b"a".to_vec()));
    }

    #[test]
    fn an_expired_key_goes_before_all_others() {
        let mut cache = full();
        cache.set(b"c", b"1", Some(1_000), 0); // the newest of the three
        assert_eq!(cache.set(b"d", b"1", None, 1_000), Some(b"c".to_vec()));
    }

    #[test]
    fn a_smaller_limit_takes_the_keys_with_the_oldest_use() {
        let mut cache = full();
        cache.get(b"a", 0);
        cache.set(b"c", b"1", Some(1_000), 0);
        assert_eq!(cache.limit(1, 1_000), [b"b"], "c is over, and a was used later than b");
        assert_eq!(cache.len(), 1);
    }

    #[test]
    fn it_does_the_same_as_a_list_in_the_order_of_use() {
        let mut dice = 1u64;
        let mut roll = |sides: u64| {
            dice ^= dice << 13;
            dice ^= dice >> 7;
            dice ^= dice << 17;
            dice % sides
        };
        let mut cache = Cache::new(5);
        let mut list: Vec<Vec<u8>> = Vec::new(); // the oldest is in front
        for step in 0..5_000 {
            let key = format!("k{}", roll(9)).into_bytes();
            let there = list.iter().position(|k| *k == key);
            match roll(5) {
                0 => {
                    assert_eq!(cache.del(&key, 0).unwrap(), there.is_some(), "step {step}");
                    there.map(|i| list.remove(i));
                }
                1..=2 => {
                    assert_eq!(cache.get(&key, 0).is_some(), there.is_some(), "step {step}");
                    if let Some(i) = there {
                        list.remove(i);
                        list.push(key);
                    }
                }
                _ => {
                    let evicted = cache.set(&key, b"v", None, 0);
                    match there {
                        Some(i) => drop(list.remove(i)),
                        None if list.len() == 5 => assert_eq!(evicted, Some(list.remove(0)), "step {step}"),
                        None => assert_eq!(evicted, None),
                    }
                    list.push(key);
                }
            }
            assert_eq!(cache.len(), list.len());
        }
    }
}
