//! A Bloom filter: a few bits for each key of a file. It answers "is this key in
//! the file?" without a look at the file.
//!
//! - "No" is always right.
//! - "Maybe" is wrong for about 1 of 100 keys that are not there, with 10 bits
//!   for each key.
//!
//! Every key has seven places in the row of bits. `insert` switches them on. If
//! one of the seven is off, the key was never inserted.

use crate::hash;

/// Seven is best for 10 bits for each key: 10 x ln 2 = 6.9.
const PLACES: u32 = 7;

#[derive(Debug, Clone, PartialEq)]
pub struct Filter {
    /// Whole bytes, and the size is counted from them. A file holds whole bytes
    /// too, so a key has the same places before and after a restart.
    pub(crate) bits: Vec<u8>,
}

impl Filter {
    pub fn new(keys: usize, bits_per_key: usize) -> Self {
        // At least one key: the filter of an empty file says no to everything.
        let bits = keys.max(1) * bits_per_key;
        Self { bits: vec![0; bits.div_ceil(8)] }
    }

    pub fn insert(&mut self, key: &[u8]) {
        if self.bits.is_empty() {
            return;
        }
        for seed in 0..PLACES {
            let place = self.place(key, seed);
            self.bits[place / 8] |= 1 << (place % 8);
        }
    }

    pub fn may_contain(&self, key: &[u8]) -> bool {
        if self.bits.is_empty() {
            return true; // no filter, so nobody knows
        }
        (0..PLACES).all(|seed| {
            let place = self.place(key, seed);
            self.bits[place / 8] & (1 << (place % 8)) != 0
        })
    }

    fn place(&self, key: &[u8], seed: u32) -> usize {
        hash(key, seed) as usize % (self.bits.len() * 8)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How many of 10,000 keys that are not there get a "maybe".
    fn wrong(files: usize, keys: usize, bits_per_key: usize) -> usize {
        let mut wrong = 0;
        for file in 0..files {
            let mut filter = Filter::new(keys, bits_per_key);
            for i in 0..keys {
                filter.insert(format!("user:{file}:{i}").as_bytes());
            }
            for i in 0..keys {
                assert!(filter.may_contain(format!("user:{file}:{i}").as_bytes()), "a No that is wrong");
            }
            wrong += (0..10_000 / files).filter(|i| filter.may_contain(format!("nobody:{file}:{i}").as_bytes())).count();
        }
        wrong
    }

    #[test]
    fn no_is_always_right_and_maybe_is_wrong_for_about_1_of_100() {
        let big = wrong(1, 1000, 10);
        assert!((50..150).contains(&big), "{big} of 10,000 with 1,000 keys in the file");
        let small = wrong(500, 4, 10);
        assert!((50..250).contains(&small), "{small} of 10,000 with 4 keys in the file");
        assert!(wrong(1, 1000, 2) > 20 * big, "two bits for each key are too few");
    }

    #[test]
    fn without_bits_the_answer_is_always_maybe() {
        let mut filter = Filter::new(100, 0);
        filter.insert(b"here");
        assert!(filter.may_contain(b"here") && filter.may_contain(b"not here"));
    }
}
