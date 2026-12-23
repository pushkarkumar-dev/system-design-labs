//! The file. It consists of blocks, and the last one is the footer: it says where
//! all the others are.
//!
//! ```text
//! block │ block │ block │ … │ footer │ where the footer starts (8 bytes)
//! ```
//!
//! The footer is at the end because the writer knows only then where everything
//! is. A reader starts with the last 8 bytes, reads the footer, and jumps to the
//! blocks that it needs.
//!
//! Each block has a checksum in front (4 bytes). A damaged block, or a file that
//! is not complete, is an error and never a wrong answer.

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;

use crate::bytes::{put_count, put_text, put_value, Bytes};
use crate::{damaged, Column, Table, Value};

/// Where a block is.
#[derive(Debug, Clone, Copy)]
pub struct Place {
    pub start: u64,
    pub len: u64,
}

#[derive(Debug)]
pub struct Footer {
    /// The columns, without any rows.
    pub schema: Table,
    pub groups: Vec<Group>,
}

#[derive(Debug)]
pub struct Group {
    pub rows: usize,
    /// One for each column.
    pub blocks: Vec<Block>,
}

#[derive(Debug)]
pub struct Block {
    pub place: Place,
    /// The smallest and the biggest value in it. v1 does not write them.
    pub min_max: Option<(Value, Value)>,
}

/// The bytes of a new file.
#[derive(Default)]
pub struct Writer(Vec<u8>);

impl Writer {
    /// Puts a block at the end, and says where it is.
    pub fn add(&mut self, block: &[u8]) -> Place {
        let start = self.0.len() as u64;
        self.0.extend(checksum(block));
        self.0.extend(block);
        Place { start, len: self.0.len() as u64 - start }
    }

    pub fn finish(mut self, footer: &Footer) -> Vec<u8> {
        let place = self.add(&footer.encode());
        put_count(place.start as usize, &mut self.0);
        self.0
    }
}

pub struct Reader {
    file: File,
    len: u64,
    bytes_read: u64,
}

impl Reader {
    pub fn open(path: &Path) -> io::Result<Self> {
        let file = File::open(path)?;
        let len = file.metadata()?.len();
        Ok(Self { file, len, bytes_read: 0 })
    }

    pub fn bytes_read(&self) -> u64 {
        self.bytes_read
    }

    /// Reads one block, and nothing else of the file.
    pub fn read(&mut self, place: Place) -> io::Result<Vec<u8>> {
        let mut sum = self.bytes(place)?;
        if sum.len() < 4 {
            return Err(damaged("the file is not complete"));
        }
        let block = sum.split_off(4);
        match checksum(&block) == sum[..] {
            true => Ok(block),
            false => Err(damaged("the file is damaged, or not complete")),
        }
    }

    pub fn footer(&mut self) -> io::Result<Footer> {
        let end = self.len.saturating_sub(8);
        let last = self.bytes(Place { start: end, len: 8 })?;
        let start = Bytes(&last).count()? as u64;
        let footer = self.read(Place { start, len: end.saturating_sub(start) })?;
        Footer::decode(&footer)
    }

    fn bytes(&mut self, Place { start, len }: Place) -> io::Result<Vec<u8>> {
        if start.checked_add(len).is_none_or(|end| end > self.len) {
            return Err(damaged("the file is not complete"));
        }
        let mut bytes = vec![0; len as usize];
        self.file.seek(SeekFrom::Start(start))?;
        self.file.read_exact(&mut bytes)?;
        self.bytes_read += len;
        Ok(bytes)
    }
}

impl Footer {
    /// The block of this column in this group.
    pub fn block<'a>(&self, group: &'a Group, name: &str) -> Option<&'a Block> {
        let place = self.schema.columns.iter().position(|(n, _)| n == name)?;
        group.blocks.get(place)
    }

    fn encode(&self) -> Vec<u8> {
        let mut bytes = Vec::new();
        put_schema(&self.schema, &mut bytes);
        put_count(self.groups.len(), &mut bytes);
        for group in &self.groups {
            put_count(group.rows, &mut bytes);
            for block in &group.blocks {
                put_count(block.place.start as usize, &mut bytes);
                put_count(block.place.len as usize, &mut bytes);
                bytes.push(u8::from(block.min_max.is_some()));
                for value in block.min_max.iter().flat_map(|(min, max)| [min, max]) {
                    put_value(value, &mut bytes);
                }
            }
        }
        bytes
    }

    fn decode(bytes: &[u8]) -> io::Result<Self> {
        let mut bytes = Bytes(bytes);
        let schema = take_schema(&mut bytes)?;
        let mut groups = Vec::new();
        for _ in 0..bytes.count()? {
            let rows = bytes.count()?;
            let mut blocks = Vec::new();
            for (_, column) in &schema.columns {
                let place = Place { start: bytes.count()? as u64, len: bytes.count()? as u64 };
                let min_max = match bytes.take(1)?[0] {
                    0 => None,
                    _ => Some((bytes.value(column)?, bytes.value(column)?)),
                };
                blocks.push(Block { place, min_max });
            }
            groups.push(Group { rows, blocks });
        }
        bytes.end()?;
        Ok(Self { schema, groups })
    }
}

/// The names of the columns, and what is in them.
pub fn put_schema(table: &Table, bytes: &mut Vec<u8>) {
    put_count(table.columns.len(), bytes);
    for (name, column) in &table.columns {
        put_text(name, bytes);
        bytes.push(u8::from(matches!(column, Column::Texts(_))));
    }
}

pub fn take_schema(bytes: &mut Bytes) -> io::Result<Table> {
    let mut schema = Table::default();
    for _ in 0..bytes.count()? {
        let name = bytes.text()?;
        let column = match bytes.take(1)?[0] {
            0 => Column::Numbers(Vec::new()),
            _ => Column::Texts(Vec::new()),
        };
        schema.columns.push((name, column));
    }
    Ok(schema)
}

/// FNV-1a. It notices every changed byte, and it fits in five lines.
fn checksum(bytes: &[u8]) -> [u8; 4] {
    let mut sum: u32 = 0x811c_9dc5;
    for byte in bytes {
        sum = (sum ^ u32::from(*byte)).wrapping_mul(0x0100_0193);
    }
    sum.to_le_bytes()
}
