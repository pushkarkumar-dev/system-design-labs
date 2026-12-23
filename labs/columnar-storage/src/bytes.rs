//! Numbers and texts as bytes: 8 bytes for a number, and for a text its length
//! (4 bytes) and its letters.

use std::io;

use crate::{damaged, Column, Value};

pub fn put_number(number: i64, bytes: &mut Vec<u8>) {
    bytes.extend(number.to_le_bytes());
}

pub fn put_count(count: usize, bytes: &mut Vec<u8>) {
    put_number(count as i64, bytes);
}

/// `Table::check` has refused longer texts.
pub fn put_text(text: &str, bytes: &mut Vec<u8>) {
    bytes.extend((text.len() as u32).to_le_bytes());
    bytes.extend(text.as_bytes());
}

pub fn put_value(value: &Value, bytes: &mut Vec<u8>) {
    match value {
        Value::Number(number) => put_number(*number, bytes),
        Value::Text(text) => put_text(text, bytes),
    }
}

pub fn put_row(column: &Column, row: usize, bytes: &mut Vec<u8>) {
    match column {
        Column::Numbers(numbers) => put_number(numbers[row], bytes),
        Column::Texts(texts) => put_text(&texts[row], bytes),
    }
}

pub fn put_all(column: &Column, bytes: &mut Vec<u8>) {
    for row in 0..column.len() {
        put_row(column, row, bytes);
    }
}

/// Takes the values out again, from the front, in the same order.
pub struct Bytes<'a>(pub &'a [u8]);

impl<'a> Bytes<'a> {
    pub fn take(&mut self, len: usize) -> io::Result<&'a [u8]> {
        if len > self.0.len() {
            return Err(damaged("the bytes end too early"));
        }
        let (front, rest) = self.0.split_at(len);
        self.0 = rest;
        Ok(front)
    }

    pub fn number(&mut self) -> io::Result<i64> {
        let mut eight = [0; 8];
        eight.copy_from_slice(self.take(8)?);
        Ok(i64::from_le_bytes(eight))
    }

    pub fn count(&mut self) -> io::Result<usize> {
        usize::try_from(self.number()?).map_err(|_| damaged("this can not be a count"))
    }

    pub fn text(&mut self) -> io::Result<String> {
        let len = self.take(4)?;
        let len = u32::from_le_bytes([len[0], len[1], len[2], len[3]]);
        String::from_utf8(self.take(len as usize)?.to_vec()).map_err(|_| damaged("this is not text"))
    }

    /// One value of the same kind as the values of this column.
    pub fn value(&mut self, like: &Column) -> io::Result<Value> {
        Ok(match like {
            Column::Numbers(_) => Value::Number(self.number()?),
            Column::Texts(_) => Value::Text(self.text()?),
        })
    }

    /// Takes one value and puts it at the end of the column.
    pub fn row_into(&mut self, column: &mut Column) -> io::Result<()> {
        match column {
            Column::Numbers(numbers) => numbers.push(self.number()?),
            Column::Texts(texts) => texts.push(self.text()?),
        }
        Ok(())
    }

    /// So many values, as a column of the same kind as this one.
    pub fn column(&mut self, like: &Column, rows: usize) -> io::Result<Column> {
        let mut column = like.pick(&[]);
        for _ in 0..rows {
            self.row_into(&mut column)?;
        }
        Ok(column)
    }

    /// Nothing may be left over.
    pub fn end(&self) -> io::Result<()> {
        match self.0.is_empty() {
            true => Ok(()),
            false => Err(damaged("there are too many bytes")),
        }
    }
}
