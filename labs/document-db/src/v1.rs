//! # v1 — Documents in a file
//!
//! Every collection has a file, and the documents are in it as typed bytes
//! (`bytes`, `collection`). A restart brings them back.
//!
//! With the id, a document is found at once: the store knows where it starts.
//!
//! The problem: a find knows a field and a value, and not the id. So it has to
//! read every document, also when only one of them fits.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::collection::Collection;
use crate::{matches, refused, DocId, Document, Filter, Found, Store};

pub struct Db {
    dir: PathBuf,
    collections: BTreeMap<String, Collection>,
}

impl Db {
    pub fn open(dir: &Path) -> io::Result<Self> {
        fs::create_dir_all(dir)?;
        let mut collections = BTreeMap::new();
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            let name = path.file_name().and_then(|name| name.to_str()).unwrap_or_default();
            if let Some(name) = name.strip_suffix(".docs") {
                collections.insert(name.to_string(), Collection::open(&path)?);
            }
        }
        Ok(Self { dir: dir.into(), collections })
    }

    pub fn read_all(&self, collection: &str) -> io::Result<Vec<Document>> {
        self.collections.get(collection).map_or(Ok(Vec::new()), Collection::read_all)
    }
}

impl Store for Db {
    fn save(&mut self, collection: &str, document: Document) -> io::Result<()> {
        if !self.collections.contains_key(collection) {
            check_name(collection)?;
            let file = Collection::open(&self.dir.join(format!("{collection}.docs")))?;
            self.collections.insert(collection.into(), file);
        }
        self.collections.get_mut(collection).unwrap().append(&document)
    }

    fn get(&self, collection: &str, id: DocId) -> io::Result<Option<Document>> {
        self.collections.get(collection).map_or(Ok(None), |documents| documents.get(id))
    }

    fn find(&self, collection: &str, filter: &Filter) -> io::Result<Found> {
        let mut found = Found::default();
        for document in self.read_all(collection)? {
            found.read += 1;
            if matches(&document, filter) {
                found.documents.push(document);
            }
        }
        Ok(found)
    }

    fn create_index(&mut self, _collection: &str, _field: &str) -> io::Result<bool> {
        Ok(false)
    }

    fn next_id(&self, collection: &str) -> DocId {
        self.collections.get(collection).map_or(1, Collection::next_id)
    }
}

/// The name becomes a file name. With `../` in it, that file would be anywhere on
/// the computer. And on a Mac, `Users` and `users` would be the same file.
pub(crate) fn check_name(name: &str) -> io::Result<()> {
    let good = |byte: u8| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_';
    match (1..=64).contains(&name.len()) && name.bytes().all(good) {
        true => Ok(()),
        false => Err(refused("a collection name has up to 64 of these: a-z 0-9 - _".into())),
    }
}
