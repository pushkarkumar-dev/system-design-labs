//! Writing and reading single bits. The first bit is the highest one of a byte.

#[derive(Debug, Default)]
pub struct BitWriter {
    pub bytes: Vec<u8>,
    /// How many bits were written.
    pub bits: usize,
}

impl BitWriter {
    /// Writes the lowest `count` bits of the number.
    pub fn write(&mut self, number: u64, count: u32) {
        for at in (0..count).rev() {
            if self.bits % 8 == 0 {
                self.bytes.push(0);
            }
            let bit = (number >> at & 1) as u8;
            self.bytes[self.bits / 8] |= bit << (7 - self.bits % 8);
            self.bits += 1;
        }
    }
}

pub struct BitReader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> BitReader<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, at: 0 }
    }

    pub fn read(&mut self, count: u32) -> u64 {
        let mut number = 0;
        for _ in 0..count {
            let bit = self.bytes[self.at / 8] >> (7 - self.at % 8) & 1;
            number = number << 1 | u64::from(bit);
            self.at += 1;
        }
        number
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_was_written_is_read_again() {
        let mut out = BitWriter::default();
        let numbers = [(1, 1), (0, 1), (0b101, 3), (300, 9), (u64::MAX, 64), (7, 12)];
        for (number, count) in numbers {
            out.write(number, count);
        }
        assert_eq!((out.bits, out.bytes.len()), (90, 12));
        let mut input = BitReader::new(&out.bytes);
        for (number, count) in numbers {
            assert_eq!(input.read(count), number);
        }
    }
}
