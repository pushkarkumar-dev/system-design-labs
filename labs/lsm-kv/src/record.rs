//! One record. The bytes are the same in the log and in the sorted files:
//!
//! ```text
//! checksum (4) │ kind (1) │ key length (4) │ value length (4) │ key │ value
//! ```
//!
//! The kind is 1 for a value and 2 for a tombstone. The checksum covers all the
//! bytes behind it. It finds a record that is cut off, and a bit that has changed.

use std::io;

use crate::{hash, Key, Value};

/// The bytes in front of the key.
pub const HEAD: usize = 13;

const LIVE: u8 = 1;
const TOMBSTONE: u8 = 2;

pub fn encode(key: &[u8], value: &Value) -> io::Result<Vec<u8>> {
    let (kind, data) = match value {
        Value::Live(data) => (LIVE, data.as_slice()),
        Value::Tombstone => (TOMBSTONE, [].as_slice()),
    };
    let key_len = u32::try_from(key.len()).map_err(io::Error::other)?;
    let value_len = u32::try_from(data.len()).map_err(io::Error::other)?;

    let mut record = vec![0, 0, 0, 0, kind];
    record.extend(key_len.to_le_bytes());
    record.extend(value_len.to_le_bytes());
    record.extend(key);
    record.extend(data);
    let sum = checksum(&record[4..]);
    record[..4].copy_from_slice(&sum);
    Ok(record)
}

/// The record at the start of `bytes`, and how many bytes it takes.
/// `None`: no whole record starts here.
pub fn decode(bytes: &[u8]) -> Option<(Key, Value, usize)> {
    let head = bytes.get(..HEAD)?;
    let number = |at: usize| u32::from_le_bytes([head[at], head[at + 1], head[at + 2], head[at + 3]]) as usize;
    let key_end = HEAD + number(5);
    let end = key_end + number(9);

    let record = bytes.get(..end)?;
    if checksum(&record[4..]) != record[..4] {
        return None;
    }
    let value = match record[4] {
        LIVE => Value::Live(record[key_end..].to_vec()),
        TOMBSTONE => Value::Tombstone,
        _ => return None,
    };
    Some((record[HEAD..key_end].to_vec(), value, end))
}

/// All records from the start of `bytes`, and how many bytes they take.
/// Reading stops at the first one that is not whole.
pub fn decode_all(bytes: &[u8]) -> (Vec<(Key, Value)>, usize) {
    let mut records = Vec::new();
    let mut good = 0;
    while let Some((key, value, len)) = decode(&bytes[good..]) {
        records.push((key, value));
        good += len;
    }
    (records, good)
}

fn checksum(bytes: &[u8]) -> [u8; 4] {
    hash(bytes, 0).to_le_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_record_comes_back_as_it_was() {
        let tricky: [(&[u8], Value); 4] = [
            (b"user:1", Value::Live(b"ana".to_vec())),
            (b"", Value::Live(vec![])),
            (&[0, 1, 2, 255], Value::Live(vec![0; 40])),
            (b"gone", Value::Tombstone),
        ];
        let mut bytes = Vec::new();
        for (key, value) in &tricky {
            bytes.extend(encode(key, value).unwrap());
        }
        let (records, good) = decode_all(&bytes);
        assert_eq!(good, bytes.len());
        assert_eq!(records, tricky.map(|(key, value)| (key.to_vec(), value)));
    }

    #[test]
    fn every_damaged_byte_and_every_cut_is_noticed() {
        let record = encode(b"user:1", &Value::Live(b"ana".to_vec())).unwrap();
        for i in 0..record.len() {
            assert_eq!(decode(&record[..i]), None, "cut after {i} bytes");
            let mut hurt = record.clone();
            hurt[i] ^= 1;
            assert_eq!(decode(&hurt), None, "one bit of byte {i}");
        }
        assert_eq!(decode(&[0; 100]), None, "a power cut can leave zeros behind");
    }
}
