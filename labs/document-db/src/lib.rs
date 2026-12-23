//! # Document database
//!
//! A document says itself what is in it, so two documents of one collection can
//! have different fields. And a query can ask for every field. Four versions,
//! each in its own module, each runs:
//!
//! - `v0` — the documents in memory. A find looks at all of them.
//! - `v1` — the documents in a file, as typed bytes. A find reads all of them.
//! - `v2` — an index: for each value of a field, the documents that have it. A
//!   find reads only those.
//! - `v3` — with more than one index, the one with the shortest list is used.
//!
//! All four give the same answers. What differs is how many documents they have
//! to read for it, so every answer says that, too (`Found`).
//!
//! The bytes of a document are in `bytes`, and the file is in `collection`.

use std::io;
use std::path::Path;

use serde::Serialize;
use serde_json::{Map, Value};

pub mod bytes;
pub mod collection;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// 1, 2, 3 … in each collection. It is in the document, too, as `_id`.
pub type DocId = u64;

/// The fields of a document.
pub type Document = Map<String, Value>;

/// The fields that a document must have, and their values.
pub type Filter = Map<String, Value>;

/// The answer to a find, and how much work it was.
#[derive(Debug, Default, Clone, PartialEq, Serialize)]
pub struct Found {
    /// In the order of their ids.
    pub documents: Vec<Document>,
    /// This many documents had to be read for it.
    pub read: usize,
    /// The field whose index helped.
    pub index: Option<String>,
}

/// What every version can do, so the same input can run through all of them.
pub trait Store: Send {
    /// Stores a document under its `_id`. An older one with this id is gone then.
    fn save(&mut self, collection: &str, document: Document) -> io::Result<()>;

    fn get(&self, collection: &str, id: DocId) -> io::Result<Option<Document>>;

    fn find(&self, collection: &str, filter: &Filter) -> io::Result<Found>;

    /// v0 and v1 have no indexes. They say `false`.
    fn create_index(&mut self, collection: &str, field: &str) -> io::Result<bool>;

    /// The id for the next new document.
    fn next_id(&self, collection: &str) -> DocId;

    /// A new document. The store gives it an id.
    fn insert(&mut self, collection: &str, mut document: Document) -> io::Result<DocId> {
        let id = self.next_id(collection);
        document.insert("_id".into(), id.into());
        self.save(collection, document)?;
        Ok(id)
    }

    /// Another document under the same id. `false` if there is no such id.
    fn replace(&mut self, collection: &str, id: DocId, mut document: Document) -> io::Result<bool> {
        if self.get(collection, id)?.is_none() {
            return Ok(false);
        }
        document.insert("_id".into(), id.into());
        self.save(collection, document)?;
        Ok(true)
    }
}

/// Opens version 0, 1, 2 or 3 in a folder.
pub fn open(version: usize, dir: &Path) -> io::Result<Box<dyn Store>> {
    Ok(match version {
        0 => Box::new(v0::Db::default()),
        1 => Box::new(v1::Db::open(dir)?),
        2 => Box::new(v2::Db::open(dir)?),
        3 => Box::new(v3::Db::open(dir)?),
        _ => return Err(io::Error::other("there are only the versions 0 to 3")),
    })
}

/// Does the document have all the fields of the filter, with the same values?
/// The text "1", the number 1 and the number 1.0 are three different values.
pub fn matches(document: &Document, filter: &Filter) -> bool {
    filter.iter().all(|(field, value)| document.get(field) == Some(value))
}

pub fn id_of(document: &Document) -> io::Result<DocId> {
    document.get("_id").and_then(Value::as_u64).ok_or_else(|| refused("a document needs an _id".into()))
}

/// The caller asked for something that does not work.
pub(crate) fn refused(what: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, what)
}
