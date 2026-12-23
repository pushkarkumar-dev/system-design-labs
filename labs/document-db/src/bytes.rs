//! A document as bytes. In front of every value stands its type, so the bytes
//! can be read without knowing what is in them. MongoDB's format, BSON, works
//! like this, too.
//!
//! ```text
//! 7        2 fields   3 "age"   2   30        4 "name"   1   3 "ana"
//! object              name      │   value     name       │   value
//!                               type: a number           type: text
//! ```
//!
//! A type takes 1 byte. A length takes 4, and a number 8.

use std::io;

use serde_json::{Map, Value};

use crate::{refused, Document};

const TEXT: u8 = 1;
const INTEGER: u8 = 2;
const DECIMAL: u8 = 3;
const BOOL: u8 = 4;
const NULL: u8 = 5;
const LIST: u8 = 6;
const OBJECT: u8 = 7;

pub fn encode(document: &Document) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    write_object(document, &mut bytes)?;
    Ok(bytes)
}

fn write(value: &Value, bytes: &mut Vec<u8>) -> io::Result<()> {
    match value {
        Value::String(text) => {
            bytes.push(TEXT);
            write_text(text, bytes)?;
        }
        Value::Number(number) => {
            if let Some(integer) = number.as_i64() {
                bytes.push(INTEGER);
                bytes.extend(integer.to_le_bytes());
            } else if let Some(decimal) = number.as_f64().filter(|_| number.is_f64()) {
                bytes.push(DECIMAL);
                bytes.extend(decimal.to_le_bytes());
            } else {
                // As a decimal it would come back as another number.
                return Err(refused(format!("the number {number} is too big")));
            }
        }
        Value::Bool(yes) => bytes.extend([BOOL, u8::from(*yes)]),
        Value::Null => bytes.push(NULL),
        Value::Array(items) => {
            bytes.push(LIST);
            write_len(items.len(), bytes)?;
            for item in items {
                write(item, bytes)?;
            }
        }
        Value::Object(fields) => write_object(fields, bytes)?,
    }
    Ok(())
}

fn write_object(fields: &Map<String, Value>, bytes: &mut Vec<u8>) -> io::Result<()> {
    bytes.push(OBJECT);
    write_len(fields.len(), bytes)?;
    for (name, value) in fields {
        write_text(name, bytes)?;
        write(value, bytes)?;
    }
    Ok(())
}

fn write_text(text: &str, bytes: &mut Vec<u8>) -> io::Result<()> {
    write_len(text.len(), bytes)?;
    bytes.extend(text.as_bytes());
    Ok(())
}

fn write_len(len: usize, bytes: &mut Vec<u8>) -> io::Result<()> {
    let len = u32::try_from(len).map_err(|_| refused("the document is too big".into()))?;
    bytes.extend(len.to_le_bytes());
    Ok(())
}

pub fn decode(mut bytes: &[u8]) -> io::Result<Document> {
    match read(&mut bytes)? {
        Value::Object(document) if bytes.is_empty() => Ok(document),
        _ => Err(damaged("this is not a document")),
    }
}

/// Reads one value from the front of `bytes`. After that, `bytes` starts behind it.
fn read(bytes: &mut &[u8]) -> io::Result<Value> {
    let kind = take(bytes, 1)?[0];
    Ok(match kind {
        TEXT => Value::String(read_text(bytes)?),
        INTEGER => i64::from_le_bytes(read_eight(bytes)?).into(),
        DECIMAL => f64::from_le_bytes(read_eight(bytes)?).into(),
        BOOL => Value::Bool(take(bytes, 1)?[0] == 1),
        NULL => Value::Null,
        LIST => {
            let mut items = Vec::new();
            for _ in 0..read_len(bytes)? {
                items.push(read(bytes)?);
            }
            Value::Array(items)
        }
        OBJECT => {
            let mut fields = Map::new();
            for _ in 0..read_len(bytes)? {
                let name = read_text(bytes)?;
                fields.insert(name, read(bytes)?);
            }
            Value::Object(fields)
        }
        _ => return Err(damaged("there is no such type")),
    })
}

fn read_text(bytes: &mut &[u8]) -> io::Result<String> {
    let len = read_len(bytes)?;
    String::from_utf8(take(bytes, len)?.to_vec()).map_err(|_| damaged("this is not text"))
}

fn read_len(bytes: &mut &[u8]) -> io::Result<usize> {
    let len = take(bytes, 4)?;
    Ok(u32::from_le_bytes([len[0], len[1], len[2], len[3]]) as usize)
}

fn read_eight(bytes: &mut &[u8]) -> io::Result<[u8; 8]> {
    let mut eight = [0; 8];
    eight.copy_from_slice(take(bytes, 8)?);
    Ok(eight)
}

fn take<'a>(bytes: &mut &'a [u8], len: usize) -> io::Result<&'a [u8]> {
    if len > bytes.len() {
        return Err(damaged("the bytes end too early"));
    }
    let (front, rest) = bytes.split_at(len);
    *bytes = rest;
    Ok(front)
}

pub(crate) fn damaged(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn document(value: Value) -> Document {
        value.as_object().unwrap().clone()
    }

    #[test]
    fn every_kind_of_value_comes_back_as_it_was() {
        let original = document(json!({
            "name": "ana", "empty": "", "age": 30, "low": i64::MIN, "score": 3.5, "one": 1.0,
            "active": true, "gone": null, "tags": ["a", 2, [false]], "home": {"city": "Rome", "": {}},
            "x".repeat(300): "a long name",
        }));
        assert_eq!(decode(&encode(&original).unwrap()).unwrap(), original);
    }

    #[test]
    fn the_bytes_are_the_ones_in_the_picture() {
        let bytes = encode(&document(json!({"age": 30, "name": "ana"}))).unwrap();
        let expected = [
            &[OBJECT, 2, 0, 0, 0][..],
            &[3, 0, 0, 0],
            b"age",
            &[INTEGER, 30, 0, 0, 0, 0, 0, 0, 0],
            &[4, 0, 0, 0],
            b"name",
            &[TEXT, 3, 0, 0, 0],
            b"ana",
        ];
        assert_eq!(bytes, expected.concat());
    }

    #[test]
    fn a_number_that_would_change_is_refused() {
        assert!(encode(&document(json!({"n": u64::MAX}))).is_err());
        assert!(encode(&document(json!({"n": [{"m": i64::MAX as u64 + 1}]}))).is_err());
    }

    #[test]
    fn bytes_that_are_cut_off_are_an_error() {
        let bytes = encode(&document(json!({"a": "text", "b": [1, 2.5, null], "c": {"d": true}}))).unwrap();
        for len in 0..bytes.len() {
            assert!(decode(&bytes[..len]).is_err(), "cut after {len} bytes");
        }
        assert!(decode(&[bytes, vec![0]].concat()).is_err(), "and one byte too many");
    }
}
