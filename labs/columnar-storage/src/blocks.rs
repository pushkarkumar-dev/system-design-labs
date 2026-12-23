//! The values of one column as a block of bytes. There are three ways to write
//! them, and the first byte says which one it is:
//!
//! ```text
//! plain        Oslo Oslo Oslo Rome Rome Oslo
//! dictionary   0 = Oslo, 1 = Rome     0 0 0 1 1 0
//! runs         3 x Oslo, 2 x Rome, 1 x Oslo
//! ```
//!
//! The numbers in a dictionary block are as short as they can be. For two words
//! that is one bit, for up to four words two bits, for up to eight three.

use std::collections::HashMap;
use std::hash::Hash;
use std::io;

use crate::bytes::{put_all, put_count, Bytes};
use crate::{damaged, Column};

const PLAIN: u8 = 1;
const DICTIONARY: u8 = 2;
const RUNS: u8 = 3;

pub fn plain(column: &Column) -> Vec<u8> {
    let mut bytes = vec![PLAIN];
    put_all(column, &mut bytes);
    bytes
}

/// Each word once, and then a small number for every row.
pub fn dictionary(column: &Column) -> Vec<u8> {
    let (first_rows, codes) = match column {
        Column::Numbers(numbers) => codes(numbers),
        Column::Texts(texts) => codes(texts),
    };
    let words = column.pick(&first_rows);

    let mut bytes = vec![DICTIONARY];
    put_count(words.len(), &mut bytes);
    put_all(&words, &mut bytes);
    pack(&codes, bits_for(words.len()), &mut bytes);
    bytes
}

/// Each run once, and how long it is.
pub fn runs(column: &Column) -> Vec<u8> {
    let starts = match column {
        Column::Numbers(numbers) => starts(numbers),
        Column::Texts(texts) => starts(texts),
    };
    let ends = starts.iter().skip(1).copied().chain([column.len()]);

    let mut bytes = vec![RUNS];
    put_count(starts.len(), &mut bytes);
    put_all(&column.pick(&starts), &mut bytes);
    for (start, end) in starts.iter().zip(ends) {
        put_count(end - start, &mut bytes);
    }
    bytes
}

/// The column that was written, in whatever way. `like` is a column of its kind.
pub fn decode(bytes: &[u8], like: &Column, rows: usize) -> io::Result<Column> {
    let mut bytes = Bytes(bytes);
    let column = match bytes.take(1)?[0] {
        PLAIN => bytes.column(like, rows)?,
        DICTIONARY => {
            let len = bytes.count()?;
            let words = bytes.column(like, len)?;
            let codes = unpack(&mut bytes, bits_for(len), rows)?;
            if codes.iter().any(|code| *code >= len) {
                return Err(damaged("there is no such word in the dictionary"));
            }
            words.pick(&codes)
        }
        RUNS => {
            let len = bytes.count()?;
            let values = bytes.column(like, len)?;
            let mut picked = Vec::new();
            for run in 0..len {
                let length = bytes.count()?;
                if length > rows - picked.len() {
                    return Err(damaged("the runs are too long"));
                }
                picked.resize(picked.len() + length, run);
            }
            values.pick(&picked)
        }
        _ => return Err(damaged("there is no such way to write a block")),
    };
    bytes.end()?;
    match column.len() == rows {
        true => Ok(column),
        false => Err(damaged("a block has the wrong number of rows")),
    }
}

/// The row in which each word comes first, and the number of the word in each row.
fn codes<T: Hash + Eq>(values: &[T]) -> (Vec<usize>, Vec<usize>) {
    let mut known = HashMap::new();
    let mut first_rows = Vec::new();
    let mut codes = Vec::new();
    for (row, value) in values.iter().enumerate() {
        let code = *known.entry(value).or_insert(first_rows.len());
        if code == first_rows.len() {
            first_rows.push(row);
        }
        codes.push(code);
    }
    (first_rows, codes)
}

/// The rows in which another value starts.
fn starts<T: PartialEq>(values: &[T]) -> Vec<usize> {
    (0..values.len()).filter(|row| *row == 0 || values[*row] != values[row - 1]).collect()
}

/// How many bits it takes to number so many words: 0, 0, 1, 2, 2, 3 …
fn bits_for(words: usize) -> usize {
    match words {
        0 | 1 => 0,
        _ => (words - 1).ilog2() as usize + 1,
    }
}

/// Writes the codes bit by bit, without a gap between them.
fn pack(codes: &[usize], bits: usize, bytes: &mut Vec<u8>) {
    let first = bytes.len();
    bytes.resize(first + (codes.len() * bits).div_ceil(8), 0);
    let mut place = 0;
    for code in codes {
        for bit in 0..bits {
            if code >> bit & 1 == 1 {
                bytes[first + place / 8] |= 1 << (place % 8);
            }
            place += 1;
        }
    }
}

fn unpack(bytes: &mut Bytes, bits: usize, rows: usize) -> io::Result<Vec<usize>> {
    let len = rows.checked_mul(bits).ok_or_else(|| damaged("too many rows"))?.div_ceil(8);
    let packed = bytes.take(len)?;
    let mut codes = Vec::new();
    let mut place = 0;
    for _ in 0..rows {
        let mut code = 0;
        for bit in 0..bits {
            code |= usize::from(packed[place / 8] >> (place % 8) & 1) << bit;
            place += 1;
        }
        codes.push(code);
    }
    Ok(codes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn numbers(rows: usize, value: impl Fn(i64) -> i64) -> Column {
        Column::Numbers((0..rows as i64).map(value).collect())
    }

    fn texts(rows: usize, value: impl Fn(usize) -> String) -> Column {
        Column::Texts((0..rows).map(value).collect())
    }

    fn columns() -> Vec<Column> {
        vec![
            numbers(0, |i| i),
            numbers(1, |_| i64::MIN),
            numbers(1000, |_| 7),
            numbers(1000, |i| i * i - 500),
            numbers(1000, |i| i / 100),
            numbers(1000, |i| i % 256),
            numbers(1000, |i| i % 257),
            texts(0, |_| String::new()),
            texts(100, |i| ["", "Oslo", "Rome", "\u{e9}\u{1f600}"][i % 4].into()),
            texts(100, |i| format!("order {i}")),
        ]
    }

    #[test]
    fn every_column_comes_back_from_every_kind_of_block() {
        for column in columns() {
            let like = column.pick(&[]);
            for block in [plain(&column), dictionary(&column), runs(&column)] {
                assert_eq!(decode(&block, &like, column.len()).unwrap(), column);
            }
            // A dictionary block can not know this: it ends with spare bits. The
            // number of rows is in the footer.
            for block in [plain(&column), runs(&column)] {
                assert!(decode(&block, &like, column.len() + 1).is_err(), "one row more than there is");
            }
        }
    }

    #[test]
    fn the_sizes_are_as_the_text_says() {
        let size = |block: Vec<u8>| block.len() - 1; // without the first byte
        let city = texts(1000, |i| ["Oslo", "Rome", "Lima", "Paris", "Berlin"][i % 5].into());
        assert_eq!(size(plain(&city)), 1000 * 4 + 200 * (4 + 4 + 4 + 5 + 6));
        assert_eq!(size(dictionary(&city)), 8 + 5 * 4 + 23 + 375, "five words: 3 bits for each row");
        let id = numbers(1000, |i| i);
        assert_eq!(size(plain(&id)), 8000);
        assert_eq!(size(dictionary(&id)), 8 + 8000 + 1250, "bigger: 1,000 words, and 10 bits for each row");
        let day = numbers(1000, |i| i / 500);
        assert_eq!(size(runs(&day)), 8 + 2 * (8 + 8));
        assert_eq!(size(runs(&id)), 8 + 1000 * (8 + 8), "twice as big: every run has one row");
    }

    #[test]
    fn a_number_gets_only_the_bits_that_it_needs() {
        let bits: Vec<usize> = [0, 1, 2, 3, 4, 5, 8, 9, 256, 257].into_iter().map(bits_for).collect();
        assert_eq!(bits, [0, 0, 1, 2, 2, 3, 3, 4, 8, 9]);
    }

    #[test]
    fn damaged_bytes_never_stop_the_program() {
        for column in columns() {
            for block in [plain(&column), dictionary(&column), runs(&column)] {
                for i in 0..block.len().min(150) {
                    let mut hurt = block.clone();
                    hurt[i] ^= 0x41;
                    let _ = decode(&hurt, &column.pick(&[]), column.len());
                    assert!(decode(&block[..i], &column.pick(&[]), column.len()).is_err(), "cut after {i} bytes");
                }
            }
        }
    }
}
