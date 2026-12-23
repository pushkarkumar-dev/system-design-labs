//! v2: the value costs only the bits that changed.
//!
//! XOR of two values has a 1 where a bit is different. The same value again gives
//! only zeros: 1 bit. For a similar value the ones are close together in the
//! middle, and only this window is written.
//!
//! "Similar" means similar in bits: 12 and 13 differ in one bit, 0.45 and 0.46 in
//! many, because neither of them is a round number in base 2.

use crate::bits::{BitReader, BitWriter};
use crate::v1::{put_count, Times};
use crate::Point;

pub fn pack(points: &[Point]) -> Vec<u8> {
    let mut out = BitWriter::default();
    let mut times = Times::default();
    let mut values = Values::default();
    put_count(points, &mut out);
    for point in points {
        times.put(point.time, &mut out);
        values.put(point.value, &mut out);
    }
    out.bytes
}

pub fn unpack(bytes: &[u8]) -> Vec<Point> {
    let mut input = BitReader::new(bytes);
    let (mut times, mut values) = (Times::default(), Values::default());
    let count = input.read(16);
    (0..count)
        .map(|_| Point { time: times.take(&mut input), value: values.take(&mut input) })
        .collect()
}

/// What has to be known about the last value.
#[derive(Debug, Default)]
pub struct Values {
    last: Option<u64>,
    window: Option<Window>,
}

/// The bits that are written: all but the first `before` and the last `after`.
#[derive(Debug, Clone, Copy)]
struct Window {
    before: u32,
    after: u32,
}

impl Window {
    /// The smallest window that has all the ones. There are 5 bits for `before`,
    /// so it can't be more than 31.
    fn around(changed: u64) -> Self {
        let before = changed.leading_zeros().min(31);
        let after = changed.trailing_zeros();
        Self { before, after }
    }

    fn length(self) -> u32 {
        64 - self.before - self.after
    }

    fn covers(self, other: Window) -> bool {
        self.before <= other.before && self.after <= other.after
    }
}

impl Values {
    pub fn put(&mut self, value: f64, out: &mut BitWriter) {
        let bits = value.to_bits();
        let Some(last) = self.last.replace(bits) else {
            return out.write(bits, 64);
        };
        let changed = last ^ bits;
        if changed == 0 {
            return out.write(0b0, 1);
        }
        let new = Window::around(changed);
        let window = match self.window {
            // The change is inside the last window: use that one again.
            Some(old) if old.covers(new) => {
                out.write(0b10, 2);
                old
            }
            _ => {
                out.write(0b11, 2);
                out.write(new.before.into(), 5);
                // The length is 1 to 64, and 6 bits hold 0 to 63.
                out.write(new.length() as u64 - 1, 6);
                new
            }
        };
        self.window = Some(window);
        let middle = changed >> window.after;
        out.write(middle, window.length());
    }

    pub fn take(&mut self, input: &mut BitReader) -> f64 {
        let bits = match self.last {
            None => input.read(64),
            Some(last) => last ^ self.take_changed(input),
        };
        self.last = Some(bits);
        f64::from_bits(bits)
    }

    fn take_changed(&mut self, input: &mut BitReader) -> u64 {
        if input.read(1) == 0 {
            return 0;
        }
        if input.read(1) == 1 {
            let before = input.read(5) as u32;
            let length = input.read(6) as u32 + 1;
            self.window = Some(Window { before, after: 64 - before - length });
        }
        let window = self.window.expect("the first window is always written");
        input.read(window.length()) << window.after
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bits_for(values: &[f64]) -> Vec<usize> {
        let (mut out, mut state) = (BitWriter::default(), Values::default());
        values
            .iter()
            .map(|&value| {
                let before = out.bits;
                state.put(value, &mut out);
                out.bits - before
            })
            .collect()
    }

    #[test]
    fn the_same_value_costs_one_bit() {
        assert_eq!(bits_for(&[0.45, 0.45, 0.45]), [64, 1, 1]);
    }

    #[test]
    fn whole_numbers_change_few_bits_and_decimals_many() {
        assert_eq!(bits_for(&[12.0, 13.0]), [64, 14]);
        assert_eq!(bits_for(&[0.45, 0.46]), [64, 60]);
    }

    /// The old version lost the length 64 and more than 31 zeros in front.
    #[test]
    fn windows_of_every_size_come_back() {
        let one = 1f64.to_bits();
        let mut values = vec![1.0];
        for shift in 0..64 {
            values.push(f64::from_bits(one ^ 1 << shift));
            values.push(f64::from_bits(one ^ u64::MAX >> shift));
            values.push(1.0);
        }
        let points: Vec<Point> = (0..).zip(&values).map(|(time, &value)| Point { time, value }).collect();
        let back = unpack(&pack(&points));
        for (point, back) in points.iter().zip(&back) {
            assert_eq!(point.value.to_bits(), back.value.to_bits());
        }
    }
}
