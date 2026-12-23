//! v1: the time costs 1 bit.
//!
//! Not the time is written down, and not the step since the last point, but how
//! much the step has changed. A point that comes on time has a change of 0.
//!
//! What is bad: the value still takes 8 bytes, also when it is the same as before.

use crate::bits::{BitReader, BitWriter};
use crate::Point;

pub fn pack(points: &[Point]) -> Vec<u8> {
    let mut out = BitWriter::default();
    let mut times = Times::default();
    put_count(points, &mut out);
    for point in points {
        times.put(point.time, &mut out);
        out.write(point.value.to_bits(), 64);
    }
    out.bytes
}

pub fn unpack(bytes: &[u8]) -> Vec<Point> {
    let mut input = BitReader::new(bytes);
    let mut times = Times::default();
    let count = input.read(16);
    (0..count)
        .map(|_| Point { time: times.take(&mut input), value: f64::from_bits(input.read(64)) })
        .collect()
}

/// The first 16 bits say how many points follow. The last byte can have bits left over.
pub fn put_count(points: &[Point], out: &mut BitWriter) {
    let count = u16::try_from(points.len()).expect("more than 65,535 points in one piece");
    out.write(count.into(), 16);
}

/// What has to be known about the time of the last point.
#[derive(Debug, Default)]
pub struct Times {
    last: i64,
    step: i64,
}

impl Times {
    pub fn put(&mut self, time: i64, out: &mut BitWriter) {
        let step = time - self.last;
        let change = step - self.step;
        self.last = time;
        self.step = step;
        put_change(change, out);
    }

    pub fn take(&mut self, input: &mut BitReader) -> i64 {
        self.step += take_change(input);
        self.last += self.step;
        self.last
    }
}

/// Small changes happen often, so they get the short codes.
fn put_change(change: i64, out: &mut BitWriter) {
    match change {
        0 => out.write(0b0, 1),
        -63..=64 => {
            out.write(0b10, 2);
            out.write((change + 63) as u64, 7);
        }
        -255..=256 => {
            out.write(0b110, 3);
            out.write((change + 255) as u64, 9);
        }
        -2047..=2048 => {
            out.write(0b1110, 4);
            out.write((change + 2047) as u64, 12);
        }
        _ => {
            out.write(0b1111, 4);
            out.write(change as u64, 64);
        }
    }
}

fn take_change(input: &mut BitReader) -> i64 {
    if input.read(1) == 0 {
        0
    } else if input.read(1) == 0 {
        input.read(7) as i64 - 63
    } else if input.read(1) == 0 {
        input.read(9) as i64 - 255
    } else if input.read(1) == 0 {
        input.read(12) as i64 - 2047
    } else {
        input.read(64) as i64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bits_for(times: &[i64]) -> Vec<usize> {
        let (mut out, mut state) = (BitWriter::default(), Times::default());
        times
            .iter()
            .map(|&time| {
                let before = out.bits;
                state.put(time, &mut out);
                out.bits - before
            })
            .collect()
    }

    #[test]
    fn a_point_on_time_costs_one_bit() {
        let start = 1_700_000_000_000;
        let times: Vec<i64> = (0..5).map(|i| start + i * 10_000).collect();
        assert_eq!(bits_for(&times), [68, 68, 1, 1, 1]);
    }

    #[test]
    fn a_missed_point_costs_two_long_codes_and_then_all_is_well() {
        let start = 1_700_000_000_000;
        let times = [0, 1, 2, 4, 5, 6].map(|i| start + i * 10_000);
        assert_eq!(bits_for(&times), [68, 68, 1, 68, 68, 1]);
    }

    /// The old version had 12 bits for the biggest case, and offsets that were off by one.
    #[test]
    fn every_change_comes_back() {
        for change in [
            0, 1, -1, -63, 64, -64, 65, -255, 256, -256, 257, -2047, 2048, -2048, 2049, 10_000, -10_000,
            i64::MAX, i64::MIN,
        ] {
            let mut out = BitWriter::default();
            put_change(change, &mut out);
            assert_eq!(take_change(&mut BitReader::new(&out.bytes)), change);
        }
    }
}
